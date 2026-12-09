import type {
  ADOPT_STARTS,
  AGENT_OWNED_STATES,
  AGENT_STATES,
  DECLARATIONS,
} from "@/modules/journal/constants/journal.constants.ts";
import type { AgentSpawn, Launch } from "@/modules/journal/schemas/domainEvent.schema.ts";

export type AgentState = (typeof AGENT_STATES)[number];
export type DeclarationKind = (typeof DECLARATIONS)[number];
export type AdoptStart = (typeof ADOPT_STARTS)[number];
export type AgentOwnedState = (typeof AGENT_OWNED_STATES)[number];

/** What the agent said about the turn it is about to end (`status_set`). */
export type Declaration = {
  readonly kind: DeclarationKind;
  readonly until: number | null;
  readonly note: string;
};

/** The prompt a person typed into an agent's terminal, as far as is worth keeping. */
export type PersonPrompt = {
  readonly at: number;
  readonly text: string;
};

/** Something outside the agent it waits for (`expect`), with the time it is due. */
export type Expectation = {
  readonly what: string;
  readonly by: number;
};

/** The session orch started for a spawned agent: its space, how it was launched and
 * the argv it ran. */
export type AgentStart = {
  readonly spaceId: string;
  readonly launch: Launch;
  readonly argv: readonly string[];
};

/** A Claude session orch supervises for one orchestrator. `version` is the state
 * version: it grows only when the agent enters a state (or enters it again), so a
 * deadline timer keyed by it goes stale exactly when the state it guards is left. */
export type Agent = {
  readonly id: string;
  readonly orchestratorId: string;
  readonly name: string;
  /** Empty until a spawned agent's session starts. */
  readonly terminalId: string;
  readonly sessionId: string | null;
  readonly transcriptPath: string | null;
  readonly state: AgentState;
  readonly stateSince: number;
  readonly deadlineAt: number | null;
  readonly line: string;
  readonly declaration: Declaration | null;
  readonly stopBlocked: boolean;
  readonly expectation: Expectation | null;
  readonly runningSubagents: number;
  /** The stalled tool call already reported, so one hang wakes once. */
  readonly alertedTool: string | null;
  /** The tool whose result ends the current wait (a permission prompt, a question). */
  readonly heldBy: string | null;
  readonly personActiveUntil: number | null;
  /** The prompt that opened the person window: when it came and its first characters,
   * so a person-active agent can say why. Kept after the window ends. */
  readonly personPrompt: PersonPrompt | null;
  /** The declaration that ended the turn, while the agent rests on it. A declared end
   * is a result the orchestrator is owed, so the person window never holds it back. */
  readonly endedWith: DeclarationKind | null;
  readonly version: number;
  readonly createdAt: number;
  /** When it was released or closed. */
  readonly releasedAt: number | null;
  /** Set when orch spawned it; an adopted agent has none. */
  readonly spawn: AgentSpawn | null;
  readonly start: AgentStart | null;
  /** Where its transcript was copied when it was closed. */
  readonly archivePath: string | null;
};

export function isPersonActive(agent: Agent, now: number): boolean {
  return agent.personActiveUntil !== null && agent.personActiveUntil > now;
}
