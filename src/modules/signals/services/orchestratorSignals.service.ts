import { Service } from "@/core/base/service.base.ts";
import type { HookEnvelope } from "@/core/schemas/hookEnvelope.schema.ts";
import type { JsonValue } from "@/core/types/json.typedefs.ts";
import { OwnershipService } from "@/modules/agents/index.ts";
import { EventDeliveryService } from "@/modules/events/index.ts";
import { ASK_TOOL } from "@/modules/gates/constants/gates.constants.ts";
import {
  AskRedirectService,
  blockStop,
  denyTool,
  OrchestratorStopGateService,
  orchestratorToolDenial,
  PersonActivityService,
} from "@/modules/gates/index.ts";
import { ProjectionsRepository } from "@/modules/journal/index.ts";
import {
  PromptPayloadSchema,
  StopPayloadSchema,
  ToolPayloadSchema,
} from "@/modules/signals/schemas/hookPayload.schema.ts";
import {
  hcSender,
  isAnswered,
  isTaskNotification,
} from "@/modules/signals/utils/hookText.utils.ts";
import { SentTextsService, WakesService } from "@/modules/wakes/index.ts";

/** The orchestrator's own hooks: whether it is at rest (for wake delivery), whether
 * The person is at its terminal (the person typed to it, or answered a question there), the tool gate that keeps it from waiting inside its turn, the
 * AskUserQuestion redirect, and the Stop gate that hands it what it has not acked: the
 * answers and questions of its own events first, then the wakes. */
export class OrchestratorSignalsService extends Service {
  private readonly wakes = this.makeService(WakesService);
  private readonly stopGate = this.makeShared(OrchestratorStopGateService);
  private readonly person = this.makeShared(PersonActivityService);
  private readonly sentTexts = this.makeShared(SentTextsService);
  private readonly ownership = this.makeShared(OwnershipService);
  private readonly projections = this.makeRepository(ProjectionsRepository);
  private readonly askRedirect = this.makeService(AskRedirectService);
  private readonly deliveries = this.makeService(EventDeliveryService);

  handle(
    orchestratorId: string,
    terminalId: string,
    envelope: HookEnvelope,
  ): JsonValue | null {
    const source = `hook:${envelope.event}`;
    switch (envelope.event) {
      case "UserPromptSubmit": {
        this.wakes.markBusy(terminalId, source);
        const prompt = PromptPayloadSchema.parse(envelope.payload).prompt;
        // A replayed prompt is hours old: it says nothing about the person being here now.
        if (
          !envelope.replayed &&
          !isTaskNotification(prompt) &&
          !this.sentTexts.wasSent(terminalId, prompt) &&
          !this.fromKnownTerminal(prompt)
        ) {
          this.person.touch(terminalId, source);
        }
        return null;
      }
      case "PostToolUse": {
        // The question was let through and answered on screen: the person is at this terminal.
        const tool = ToolPayloadSchema.parse(envelope.payload);
        if (
          !envelope.replayed &&
          tool.tool_name === ASK_TOOL &&
          isAnswered(tool.tool_response ?? null)
        ) {
          this.person.touch(terminalId, source);
        }
        return null;
      }
      case "PreToolUse": {
        const tool = ToolPayloadSchema.parse(envelope.payload);
        if (tool.tool_name === ASK_TOOL) {
          return this.askRedirect.redirect(
            {
              orchestratorId,
              agentId: null,
              name:
                this.projections.orchestratorById(orchestratorId)?.name ?? orchestratorId,
              terminalId,
            },
            tool.tool_input ?? null,
          );
        }
        const reason = orchestratorToolDenial(tool.tool_name, tool.tool_input ?? null);
        return reason === null ? null : denyTool(reason);
      }
      case "Stop": {
        const delivery = envelope.replayed
          ? null
          : this.deliveries.takeForStop(`orch:${orchestratorId}`);
        if (delivery !== null) return blockStop(delivery);
        const stop = StopPayloadSchema.parse(envelope.payload);
        const reason = envelope.replayed
          ? null
          : this.stopGate.decide(orchestratorId, stop.stop_hook_active ?? false);
        if (reason !== null) return blockStop(reason);
        this.wakes.markAtRest(terminalId, source);
        return null;
      }
      default:
        return null;
    }
  }

  /** An `hc send` from an agent or orchestrator orch knows is not the person typing. A sender
   * orch does not know stays a person: the person may run `hc send` from their own shell. */
  private fromKnownTerminal(prompt: string): boolean {
    const sender = hcSender(prompt);
    return sender !== null && this.ownership.ownerOf(sender) !== null;
  }
}
