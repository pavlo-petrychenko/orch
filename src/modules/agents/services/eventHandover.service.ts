import { Service } from "@/core/base/service.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import { AgentsService } from "@/modules/agents/services/agents.service.ts";
import {
  type Agent,
  AgentRepository,
  AppendService,
  BLOCKING_EVENT_KINDS,
  isFinal,
  isUnanswered,
  QueueEventRepository,
} from "@/modules/journal/index.ts";

/** Moves the live events of a gone agent to the agent that took its place, so an Ask
 * thread or a plan review does not stay with someone who can no longer answer it. */
export class EventHandoverService extends Service {
  private readonly events = this.makeRepository(QueueEventRepository);
  private readonly agents = this.makeRepository(AgentRepository);
  private readonly appender = this.makeService(AppendService);
  private readonly agentsService = this.makeService(AgentsService);

  /** `adopted` took a terminal over: every released or closed agent of the same
   * orchestrator that sat on it hands its live events to it. Returns how many moved. */
  forAdoption(adopted: Agent, source: string): number {
    if (adopted.terminalId === "") return 0;
    return this.agents
      .finalOnTerminal(adopted.orchestratorId, adopted.terminalId)
      .reduce((moved, gone) => {
        const result = this.move(gone, adopted, source);
        return moved + (result.ok ? result.value : 0);
      }, 0);
  }

  /** The live events of `from`, which must be released or closed, go to `to`, which must
   * be live in the same orchestrator. A blocking event that still waits holds `to`. */
  move(from: Agent, to: Agent, source: string): Result<number, OperationError> {
    const refusal = this.refusal(from, to);
    if (refusal !== null) return err({ code: "conflict", message: refusal });
    const moving = this.events.liveOfAgent(from.id);
    if (moving.length === 0) return ok(0);
    this.appender.append(
      { type: "EventsReassigned", fromAgentId: from.id, toAgentId: to.id },
      source,
    );
    for (const event of moving) {
      const now = this.events.byId(event.id);
      if (now === null || !BLOCKING_EVENT_KINDS.includes(now.kind)) continue;
      if (!isUnanswered(now)) continue;
      const current = this.agents.byId(to.id);
      if (current !== null) {
        this.agentsService.observe(
          current,
          { kind: "eventOpened", eventId: now.id, title: now.title },
          "event:opened",
        );
      }
    }
    return ok(moving.length);
  }

  private refusal(from: Agent, to: Agent): string | null {
    if (from.id === to.id) return "an agent cannot hand its events to itself";
    if (from.orchestratorId !== to.orchestratorId) {
      return `${from.name} and ${to.name} belong to different orchestrators`;
    }
    if (!isFinal(from.state)) {
      return `${from.name} is ${from.state}; only a released or closed agent hands its events over`;
    }
    if (isFinal(to.state)) return `${to.name} is ${to.state}; it cannot take events`;
    return null;
  }
}
