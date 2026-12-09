import { Service } from "@/core/base/service.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import {
  type Agent,
  AgentRepository,
  type AgentSignal,
  agentWakeText,
  AppendService,
  entityKey,
  hasDeadline,
  isAgentOwned,
  isPersonActive,
  journalTimingsFrom,
  nextAgent,
} from "@/modules/journal/index.ts";
import type { ActivityProbe } from "@/modules/power/index.ts";
import { WakesService } from "@/modules/wakes/index.ts";

/** The one way an agent's state changes from outside the journal. A signal that would
 * change nothing is not logged. Entering a state the orchestrator owns raises its wake
 * at once, keyed by `(agent, version)`; the deadline timer the reducer schedules for
 * the same key is the backstop if the daemon dies in between. */
export class AgentsService extends Service {
  private readonly appender = this.makeService(AppendService);
  private readonly wakes = this.makeService(WakesService);
  private readonly agents = this.makeRepository(AgentRepository);

  observe(agent: Agent, signal: AgentSignal, source: string): Agent {
    const now = this.gateways.clock.nowMs();
    const timings = journalTimingsFrom(this.config);
    if (nextAgent(agent, signal, now, timings) === agent) return agent;
    const appended = this.appender.append(
      { type: "AgentObserved", agentId: agent.id, signal },
      source,
    );
    const next = appended.state.agents.get(agent.id) ?? agent;
    if (this.wakesNow(agent, next, now)) {
      this.wakes.raise(
        next.orchestratorId,
        entityKey("agent", next.id),
        next.version,
        agentWakeText(next),
        next.state,
      );
    }
    return next;
  }

  /** The agent the calling terminal belongs to: the MCP tools agents call speak for
   * the terminal they run in, never for a session id. */
  callerAgent(tool: string): Result<Agent, OperationError> {
    const terminalId = this.ctx.caller.terminalId;
    const agent = terminalId === null ? null : this.agents.byTerminal(terminalId);
    if (agent !== null) return ok(agent);
    return err({
      code: "forbidden",
      message: `${tool} is for agents orch supervises; terminal ${terminalId ?? "(none)"} is not one`,
    });
  }

  /** True while any agent is not released: the machine stays awake for it. */
  activityProbe(): ActivityProbe {
    return { isActive: () => this.agents.live().length > 0 };
  }

  private wakesNow(before: Agent, after: Agent, now: number): boolean {
    if (after.version === before.version) return false;
    if (!hasDeadline(after.state) || isAgentOwned(after.state)) return false;
    // A declared turn end is a result, not a guess about what the agent needs.
    return after.endedWith !== null || !isPersonActive(after, now);
  }
}
