import type { Agent } from "@/modules/journal/index.ts";

/** States a turn may end in without a declaration: the agent already said what it
 * waits for (`expect`), or a person has to answer. */
const DECLARED_BY_STATE: ReadonlySet<string> = new Set([
  "waiting_person",
  "waiting_external",
]);

export type AgentStop = {
  readonly stopHookActive: boolean;
  readonly backgroundTasks: number;
  readonly replayed: boolean;
};

/** Whether an agent's Stop is blocked to ask for a declaration. Once per turn: not
 * when it declared, not when this turn was blocked already (or Claude says a Stop hook
 * already continued it), not while Claude runs a background task for it (that is the
 * declaration), and never for a replayed event, whose session is long past. */
export function agentStopBlocks(agent: Agent, stop: AgentStop): boolean {
  if (stop.replayed || stop.stopHookActive || agent.stopBlocked) return false;
  if (stop.backgroundTasks > 0) return false;
  if (agent.declaration !== null) return false;
  return !DECLARED_BY_STATE.has(agent.state) && agent.state !== "released";
}
