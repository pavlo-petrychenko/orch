import { Service } from "@/core/base/service.base.ts";
import type { JsonValue } from "@/core/types/json.typedefs.ts";
import { AgentsService } from "@/modules/agents/index.ts";
import {
  EventsService,
  EventWaitersService,
  TERMINAL_RESOLVE_REASON,
  WAIT_POLL_MS,
} from "@/modules/events/index.ts";
import {
  PERMISSION_DENIED_MESSAGE,
  PERMISSION_TIMEOUT_REASON,
} from "@/modules/gates/constants/gates.constants.ts";
import { PermissionWaitsService } from "@/modules/gates/services/permissionWaits.service.ts";
import {
  allowPermission,
  denyPermission,
} from "@/modules/gates/utils/claudeOutput.utils.ts";
import {
  type PermissionRequest,
  permissionDraft,
} from "@/modules/gates/utils/permissionDraft.utils.ts";
import {
  type Agent,
  AgentRepository,
  isFinalEvent,
  type QueueEvent,
  QueueEventRepository,
} from "@/modules/journal/index.ts";

const MS_PER_SECOND = 1000;

/** An agent's permission prompt as an event the person can answer from anywhere: the hook
 * raises it and blocks until the person allows or denies, up to `events.permission_wait_s`.
 * The prompt stays on screen the whole time, so the person can still answer there, and what the person
 * answers there wins. No answer in time is no decision, which leaves the prompt as it
 * was. */
export class PermissionGateService extends Service {
  private readonly events = this.makeService(EventsService);
  private readonly rows = this.makeRepository(QueueEventRepository);
  private readonly agents = this.makeRepository(AgentRepository);
  private readonly agentsService = this.makeService(AgentsService);
  private readonly waiters = this.makeShared(EventWaitersService);
  private readonly waits = this.makeShared(PermissionWaitsService);

  async decide(
    agent: Agent,
    terminalId: string,
    request: PermissionRequest,
  ): Promise<JsonValue | null> {
    const raiser = {
      orchestratorId: agent.orchestratorId,
      agentId: agent.id,
      terminalId,
    };
    const { event } = this.events.createByHook(raiser, {
      ...permissionDraft(request, agent.name),
      dedupeKey: `permission:${terminalId}`,
    });
    this.waits.begin(terminalId, { eventId: event.id, toolName: request.toolName });
    const deadline =
      this.gateways.clock.nowMs() + this.config.events.permissionWaitS * MS_PER_SECOND;
    try {
      return await this.awaitAnswer(event.id, deadline, agent, request);
    } finally {
      this.waits.end(terminalId, event.id);
    }
  }

  /** The prompt was answered (or the turn given up) in the terminal, so the person's event for
   * it has nothing left to ask. `tool` is the call that just ran, when one did. */
  answeredInTerminal(terminalId: string, tool: string | null): void {
    const pending = this.waits.pendingOf(terminalId);
    if (pending === null || (tool !== null && tool !== pending.toolName)) return;
    const event = this.rows.byId(pending.eventId);
    if (event !== null) this.events.resolve(event, "hook", TERMINAL_RESOLVE_REASON);
  }

  /** Ends, as expired, every permission event still open: a daemon that restarted lost
   * the hooks that were blocked on them. */
  expireOrphans(): void {
    for (const event of this.rows.live(null)) {
      if (event.kind === "permission") {
        this.events.expire(event, "hook", "orch restarted before an answer");
      }
    }
  }

  private async awaitAnswer(
    id: string,
    deadline: number,
    agent: Agent,
    request: PermissionRequest,
  ): Promise<JsonValue | null> {
    const current = this.rows.byId(id);
    if (current === null) return null;
    if (current.state === "answered") return this.decision(current, agent, request);
    if (isFinalEvent(current)) return null;
    const remaining = deadline - this.gateways.clock.nowMs();
    if (remaining <= 0) {
      this.events.expire(current, "hook", PERMISSION_TIMEOUT_REASON);
      return null;
    }
    await this.waiters.sleep(id, Math.min(remaining, WAIT_POLL_MS));
    return this.awaitAnswer(id, deadline, agent, request);
  }

  private decision(
    event: QueueEvent,
    agent: Agent,
    request: PermissionRequest,
  ): JsonValue | null {
    const answer = event.answer;
    if (answer === null) return null;
    this.events.delivered(event, "hook");
    // The tool is about to run, or was refused: either way the prompt is over. The
    // agent is read again: it has moved on since the hook began.
    const current = this.agents.byId(agent.id);
    if (current !== null) {
      this.agentsService.observe(
        current,
        { kind: "tool", toolName: request.toolName },
        "hook:PermissionRequest",
      );
    }
    if (answer.action === "deny") {
      const reason = answer.text ?? "";
      return denyPermission(
        reason === "" ? PERMISSION_DENIED_MESSAGE : `orch: ${reason}`,
      );
    }
    return allowPermission(answer.action === "allow_always" ? request.suggestions : []);
  }
}
