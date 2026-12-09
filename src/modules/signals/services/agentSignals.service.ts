import { Service } from "@/core/base/service.base.ts";
import type { HookEnvelope } from "@/core/schemas/hookEnvelope.schema.ts";
import type { JsonValue } from "@/core/types/json.typedefs.ts";
import { AgentsService, OwnershipService } from "@/modules/agents/index.ts";
import { EventDeliveryService } from "@/modules/events/index.ts";
import { ASK_TOOL } from "@/modules/gates/constants/gates.constants.ts";
import {
  agentStopBlocks,
  AskRedirectService,
  blockStop,
  isPlanReviewTool,
  isPlanSubmit,
  PermissionGateService,
  StopReasonService,
} from "@/modules/gates/index.ts";
import {
  type Agent,
  AgentRepository,
  type AgentSignal,
} from "@/modules/journal/index.ts";
import { PlanFallbackService } from "@/modules/planReview/index.ts";
import {
  PERMISSION_PROMPT,
  SESSION_CONTINUES,
} from "@/modules/signals/constants/signals.constants.ts";
import {
  NotificationPayloadSchema,
  PromptPayloadSchema,
  SessionPayloadSchema,
  StopPayloadSchema,
  ToolPayloadSchema,
} from "@/modules/signals/schemas/hookPayload.schema.ts";
import {
  hcSender,
  isTaskNotification,
  promptHead,
  questionText,
  toolSummary,
} from "@/modules/signals/utils/hookText.utils.ts";
import { SentTextsService, WakesService } from "@/modules/wakes/index.ts";

/** Turns one hook from an agent's terminal into agent signals, and answers the one hook
 * that can carry a decision for an agent: Stop, blocked once per turn without a
 * declaration. Every other hook is allowed with no decision. */
export class AgentSignalsService extends Service {
  private readonly agentsService = this.makeService(AgentsService);
  private readonly agents = this.makeRepository(AgentRepository);
  private readonly wakes = this.makeService(WakesService);
  private readonly ownership = this.makeShared(OwnershipService);
  private readonly sentTexts = this.makeShared(SentTextsService);
  private readonly permissions = this.makeService(PermissionGateService);
  private readonly askRedirect = this.makeService(AskRedirectService);
  private readonly deliveries = this.makeService(EventDeliveryService);
  private readonly stopReasons = this.makeService(StopReasonService);
  private readonly planFallback = this.makeShared(PlanFallbackService);

  async handle(
    agentId: string,
    terminalId: string,
    envelope: HookEnvelope,
  ): Promise<JsonValue | null> {
    const found = this.agents.byId(agentId);
    if (found === null || found.state === "released") return null;
    const source = `hook:${envelope.event}`;
    // A session that ends is not one to follow: binding it would revive an agent its
    // lost terminal already ended, and its "lost" would then wake a second time.
    const agent =
      envelope.event === "SessionEnd"
        ? found
        : this.bindSession(found, envelope.payload, source);
    const observe = (signal: AgentSignal) =>
      this.agentsService.observe(agent, signal, source);
    const payload = envelope.payload;

    switch (envelope.event) {
      case "UserPromptSubmit": {
        const prompt = PromptPayloadSchema.parse(payload).prompt;
        this.wakes.markBusy(terminalId, source);
        this.permissions.answeredInTerminal(terminalId, null);
        observe({
          kind: "prompt",
          byPerson: this.isPerson(terminalId, prompt),
          text: promptHead(prompt),
        });
        return null;
      }
      case "PreToolUse": {
        const tool = ToolPayloadSchema.parse(payload);
        if (tool.tool_name === ASK_TOOL && envelope.replayed) {
          // The question was already put to the screen while orch was down.
          observe({ kind: "ask", question: questionText(tool.tool_input ?? null) });
          return null;
        }
        if (tool.tool_name === ASK_TOOL) {
          return this.askRedirect.redirect(
            {
              orchestratorId: agent.orchestratorId,
              agentId: agent.id,
              name: agent.name,
              terminalId,
            },
            tool.tool_input ?? null,
          );
        }
        observe({ kind: "tool", toolName: tool.tool_name });
        if (!envelope.replayed && isPlanSubmit(tool.tool_name)) {
          // Plan review announces the plan in its event log; only when that stays
          // silent does the tool call itself say the agent waits on a person.
          this.planFallback.expect(agent.id, this.gateways.clock.nowMs());
        }
        return null;
      }
      case "PostToolUse": {
        const tool = ToolPayloadSchema.parse(payload);
        this.permissions.answeredInTerminal(terminalId, tool.tool_name);
        if (!isPlanReviewTool(tool.tool_name)) {
          observe({ kind: "tool", toolName: tool.tool_name });
        }
        return null;
      }
      case "PermissionRequest": {
        const tool = ToolPayloadSchema.parse(payload);
        observe({
          kind: "permission",
          toolName: tool.tool_name,
          detail: toolSummary(tool.tool_input ?? null),
        });
        // A replayed prompt is long gone: nobody is there to give a decision to.
        if (envelope.replayed) return null;
        return this.permissions.decide(agent, terminalId, {
          toolName: tool.tool_name,
          toolInput: tool.tool_input ?? null,
          suggestions: tool.permission_suggestions ?? [],
        });
      }
      case "Notification": {
        const notice = NotificationPayloadSchema.parse(payload);
        if (notice.notification_type === PERMISSION_PROMPT) {
          observe({ kind: "permission", toolName: "", detail: notice.message ?? "" });
        }
        return null;
      }
      case "Stop":
        return this.stop(agent, terminalId, envelope, source);
      case "SubagentStart":
        observe({ kind: "subagent", delta: 1 });
        return null;
      case "SubagentStop":
        observe({ kind: "subagent", delta: -1 });
        return null;
      case "SessionEnd": {
        this.permissions.answeredInTerminal(terminalId, null);
        const reason = SessionPayloadSchema.parse(payload).reason ?? "other";
        if (!SESSION_CONTINUES.includes(reason)) {
          observe({ kind: "lost", reason: `its session ended (${reason})` });
        }
        return null;
      }
      case "SessionStart":
        return null;
    }
  }

  /** Whether a prompt is a person typing. Not: a background task's result, a text orch
   * typed itself, or a message from a terminal orch knows (`hc send` from an
   * orchestrator or an agent). A message from a terminal orch does not know stays a
   * person, since the person may run `hc send` from their own shell. The one place that
   * decides `byPerson`. */
  private isPerson(terminalId: string, prompt: string): boolean {
    if (isTaskNotification(prompt) || this.sentTexts.wasSent(terminalId, prompt)) {
      return false;
    }
    const sender = hcSender(prompt);
    return sender === null || this.ownership.ownerOf(sender) === null;
  }

  private async stop(
    agent: Agent,
    terminalId: string,
    envelope: HookEnvelope,
    source: string,
  ): Promise<JsonValue | null> {
    this.permissions.answeredInTerminal(terminalId, null);
    // What the person said while the agent worked goes first: it may change what the agent
    // should declare.
    const delivery = envelope.replayed
      ? null
      : this.deliveries.takeForStop(`agent:${agent.id}`);
    if (delivery !== null) return blockStop(delivery);
    const stop = StopPayloadSchema.parse(envelope.payload);
    const backgroundTasks = (stop.background_tasks ?? []).length;
    const blocks = agentStopBlocks(agent, {
      stopHookActive: stop.stop_hook_active ?? false,
      backgroundTasks,
      replayed: envelope.replayed,
    });
    if (blocks) {
      this.agentsService.observe(agent, { kind: "stopBlocked" }, source);
      return blockStop(await this.stopReasons.agentReason());
    }
    this.agentsService.observe(agent, { kind: "stop", backgroundTasks }, source);
    this.wakes.markAtRest(terminalId, source);
    return null;
  }

  /** Every hook carries the session; `/clear` or a resume changes it, and the stall
   * scan needs the current transcript. */
  private bindSession(agent: Agent, payload: JsonValue, source: string): Agent {
    const session = SessionPayloadSchema.safeParse(payload);
    if (!session.success || session.data.session_id === undefined) return agent;
    return this.agentsService.observe(
      agent,
      {
        kind: "session",
        sessionId: session.data.session_id,
        transcriptPath: session.data.transcript_path ?? null,
      },
      source,
    );
  }
}
