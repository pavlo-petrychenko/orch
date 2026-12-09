import {
  AGENT_DAEMON_STATES,
  AGENT_FINAL_STATES,
  AGENT_OWNED_STATES,
  EVENT_HELD,
} from "@/modules/journal/constants/journal.constants.ts";
import {
  type Agent,
  type AgentState,
  isPersonActive,
} from "@/modules/journal/entities/agent.entity.ts";
import type {
  AgentSignal,
  DomainEvent,
} from "@/modules/journal/schemas/domainEvent.schema.ts";
import type {
  AgentTimings,
  DomainState,
  OutboxEffect,
  ReduceResult,
  TimerEffect,
} from "@/modules/journal/types/journal.typedefs.ts";
import {
  adoptionLine,
  agentWakeText,
  overdueLine,
  shortTime,
  withNote,
} from "@/modules/journal/utils/agentText.utils.ts";
import { withAgent } from "@/modules/journal/utils/domainState.utils.ts";
import { entityKey } from "@/modules/journal/utils/entityKey.utils.ts";

import { raiseWake, type WakeStep } from "./ackChain.reducer.ts";

type Adopted = Extract<DomainEvent, { type: "AgentAdopted" }>;
type SpawnRequested = Extract<DomainEvent, { type: "AgentSpawnRequested" }>;
type Started = Extract<DomainEvent, { type: "AgentStarted" }>;
type Closed = Extract<DomainEvent, { type: "AgentClosed" }>;

const ASK_TOOL = "AskUserQuestion";

/** States a tool call proves the agent has left: it is running tools again. */
const LEFT_BY_ANY_TOOL: ReadonlySet<AgentState> = new Set([
  "stalled",
  "turn_ended",
  "lost",
]);

/** States a Stop does not end: the agent waits on a person or on the outside world. */
const KEPT_ACROSS_STOP: ReadonlySet<AgentState> = new Set([
  "waiting_person",
  "waiting_external",
]);

export function hasDeadline(state: AgentState): boolean {
  return state !== "working" && !isFinal(state);
}

export function isFinal(state: AgentState): boolean {
  return AGENT_FINAL_STATES.includes(state);
}

export function isAgentOwned(state: AgentState): boolean {
  return AGENT_OWNED_STATES.includes(state);
}

function unchanged(state: DomainState): ReduceResult {
  return { state, effects: [] };
}

/** Whether the person window may hold a state's wake back. A turn the agent ended with
 * a declaration is a result it stated, so that one is never held. */
type WindowRule = "held" | "ignored";

/** Enters `state` (again, if it is the current one): a new state version, so the
 * previous deadline timer goes stale. A state the orchestrator owns is due at once,
 * or when the person talking to the agent has gone quiet: their window holds the wake
 * back, it never drops it (unless `windowRule` is `ignored`). */
function enter(
  agent: Agent,
  state: AgentState,
  now: number,
  line: string,
  deadlineAt: number | null = null,
  windowRule: WindowRule = "held",
): Agent {
  const quietAt =
    windowRule === "ignored" ? now : Math.max(now, agent.personActiveUntil ?? now);
  const explicit = isAgentOwned(state) || AGENT_DAEMON_STATES.includes(state);
  const due = hasDeadline(state) && !explicit ? quietAt : deadlineAt;
  return {
    ...agent,
    state,
    stateSince: now,
    line,
    deadlineAt: hasDeadline(state) ? due : null,
    endedWith: null,
    version: agent.version + 1,
  };
}

function afterTool(agent: Agent, toolName: string, now: number): Agent {
  const held = agent.heldBy;
  const leaves =
    LEFT_BY_ANY_TOOL.has(agent.state) ||
    (agent.state === "waiting_permission" && (held === null || toolName === held)) ||
    (agent.state === "waiting_person" && (held === null || toolName === held));
  return leaves ? enter({ ...agent, heldBy: null }, "working", now, "working") : agent;
}

function afterStop(
  agent: Agent,
  backgroundTasks: number,
  now: number,
  timings: AgentTimings,
): Agent {
  const cleared = { ...agent, declaration: null, stopBlocked: false, heldBy: null };
  if (KEPT_ACROSS_STOP.has(agent.state)) {
    return { ...cleared, heldBy: agent.heldBy };
  }
  const declaration = agent.declaration;
  if (declaration?.kind === "background") {
    const until = declaration.until ?? now + timings.backgroundDefaultMs;
    const line = withNote(`background until ${shortTime(until)}`, declaration.note);
    return enter(cleared, "background", now, line, until);
  }
  if (declaration !== null) {
    const line = withNote(`turn ended (${declaration.kind})`, declaration.note);
    const ended = enter(cleared, "turn_ended", now, line, null, "ignored");
    return { ...ended, endedWith: declaration.kind };
  }
  if (backgroundTasks > 0) {
    // Claude ended the turn on a task it still runs: its result starts the next turn.
    const until = now + timings.backgroundDefaultMs;
    const line = `background until ${shortTime(until)}: ${backgroundTasks} task(s) still running`;
    return enter(cleared, "background", now, line, until);
  }
  return enter(cleared, "turn_ended", now, "turn ended with no declaration");
}

/** The agent state machine: one signal, the next agent. The same object comes back
 * when nothing changed, and a released agent never changes again. */
export function nextAgent(
  agent: Agent,
  signal: AgentSignal,
  now: number,
  timings: AgentTimings,
): Agent {
  if (isFinal(agent.state)) return agent;
  switch (signal.kind) {
    case "prompt": {
      const newTurn: Agent = {
        ...agent,
        declaration: null,
        stopBlocked: false,
        expectation: null,
        heldBy: null,
      };
      const fresh: Agent = signal.byPerson
        ? {
            ...newTurn,
            personActiveUntil: now + timings.personActiveMs,
            personPrompt: { at: now, text: signal.text ?? "" },
          }
        : newTurn;
      return agent.state === "working" ? fresh : enter(fresh, "working", now, "working");
    }
    case "tool":
      return afterTool(agent, signal.toolName, now);
    case "ask":
      if (agent.state === "waiting_person" && agent.heldBy === ASK_TOOL) return agent;
      return enter(
        { ...agent, heldBy: ASK_TOOL },
        "waiting_person",
        now,
        `asks: ${signal.question}`,
      );
    case "planReview":
      if (agent.state === "waiting_person") return agent;
      return enter({ ...agent, heldBy: null }, "waiting_person", now, "plan review");
    case "permission":
      if (agent.state === "waiting_permission") return agent;
      return enter(
        { ...agent, heldBy: signal.toolName === "" ? null : signal.toolName },
        "waiting_permission",
        now,
        withNote(`permission prompt for ${signal.toolName}`, signal.detail),
      );
    case "stop":
      return afterStop(agent, signal.backgroundTasks, now, timings);
    case "stopBlocked":
      return agent.stopBlocked ? agent : { ...agent, stopBlocked: true };
    case "subagent": {
      const running = Math.max(0, agent.runningSubagents + signal.delta);
      return running === agent.runningSubagents
        ? agent
        : { ...agent, runningSubagents: running };
    }
    case "session": {
      const bound: Agent = {
        ...agent,
        sessionId: signal.sessionId,
        transcriptPath: signal.transcriptPath ?? agent.transcriptPath,
      };
      if (agent.state === "lost" || agent.state === "spawning") {
        return enter(bound, "working", now, "working");
      }
      const same =
        agent.sessionId === bound.sessionId &&
        agent.transcriptPath === bound.transcriptPath;
      return same ? agent : bound;
    }
    case "declare":
      return {
        ...agent,
        declaration: { kind: signal.declaration, until: signal.until, note: signal.note },
      };
    case "expect":
      return enter(
        { ...agent, expectation: { what: signal.what, by: signal.by } },
        "waiting_external",
        now,
        `expects "${signal.what}" by ${shortTime(signal.by)}`,
        signal.by,
      );
    case "eventOpened":
      if (agent.state === "waiting_person" && agent.heldBy === EVENT_HELD) return agent;
      return enter(
        { ...agent, heldBy: EVENT_HELD },
        "waiting_person",
        now,
        `waits on the user: ${signal.title}`,
      );
    case "eventsCleared":
      if (agent.state !== "waiting_person" || agent.heldBy !== EVENT_HELD) return agent;
      if (signal.restsAs === "turn_ended") {
        return enter(
          { ...agent, heldBy: null },
          "turn_ended",
          now,
          "turn ended with no declaration",
        );
      }
      return enter({ ...agent, heldBy: null }, "working", now, "working");
    case "stalled":
      if (agent.state !== "working") return agent;
      return enter(
        { ...agent, alertedTool: signal.toolUseId },
        "stalled",
        now,
        signal.detail,
      );
    case "lost":
      if (agent.state === "lost") return agent;
      return enter(agent, "lost", now, `lost: ${signal.reason}`);
  }
}

function deadlineTimer(agent: Agent): TimerEffect {
  return {
    kind: "timer",
    timerKind: "agent.deadline",
    dueAt: agent.deadlineAt ?? 0,
    entity: entityKey("agent", agent.id),
    entityVersion: agent.version,
    event: { type: "AgentDeadlineDue", agentId: agent.id },
  };
}

/** Exactly one deadline timer for each state entered that has a deadline. */
function settle(state: DomainState, before: Agent, after: Agent): ReduceResult {
  if (after === before) return unchanged(state);
  const entered = after.version !== before.version && hasDeadline(after.state);
  return {
    state: withAgent(state, after),
    effects: entered ? [deadlineTimer(after)] : [],
  };
}

/** An adopted session starts in `working` unless it was already at rest or blocked
 * on a permission prompt: then it starts in that state, due at once, so the
 * orchestrator is woken for a session nothing else will ever signal. */
export function reduceAgentAdopted(
  state: DomainState,
  event: Adopted,
  now: number,
): ReduceResult {
  if (!state.orchestrators.has(event.orchestratorId)) return unchanged(state);
  if (state.agents.has(event.agentId)) return unchanged(state);
  const adopted: Agent = {
    id: event.agentId,
    orchestratorId: event.orchestratorId,
    name: event.name,
    terminalId: event.terminalId,
    sessionId: null,
    transcriptPath: null,
    state: "working",
    stateSince: now,
    deadlineAt: null,
    line: "adopted",
    declaration: null,
    stopBlocked: false,
    expectation: null,
    runningSubagents: 0,
    alertedTool: null,
    heldBy: null,
    personActiveUntil: null,
    personPrompt: null,
    endedWith: null,
    version: 1,
    createdAt: now,
    releasedAt: null,
    spawn: null,
    start: null,
    archivePath: null,
  };
  const line = adoptionLine(event.startsAs);
  if (line === null) return { state: withAgent(state, adopted), effects: [] };
  const entered = enter({ ...adopted, version: 0 }, event.startsAs, now, line);
  return { state: withAgent(state, entered), effects: [deadlineTimer(entered)] };
}

/** `agent_spawn`: the agent waits in `spawning` while the outbox makes its worktree,
 * and is lost if that takes longer than the worktree timeout. */
export function reduceAgentSpawnRequested(
  state: DomainState,
  event: SpawnRequested,
  now: number,
  timings: AgentTimings,
): ReduceResult {
  if (!state.orchestrators.has(event.orchestratorId)) return unchanged(state);
  if (state.agents.has(event.agentId)) return unchanged(state);
  const agent: Agent = {
    id: event.agentId,
    orchestratorId: event.orchestratorId,
    name: event.name,
    terminalId: "",
    sessionId: null,
    transcriptPath: null,
    state: "spawning",
    stateSince: now,
    deadlineAt: now + timings.worktreeTimeoutMs,
    line: `making worktree ${event.spawn.worktree}`,
    declaration: null,
    stopBlocked: false,
    expectation: null,
    runningSubagents: 0,
    alertedTool: null,
    heldBy: null,
    personActiveUntil: null,
    personPrompt: null,
    endedWith: null,
    version: 1,
    createdAt: now,
    releasedAt: null,
    spawn: event.spawn,
    start: null,
    archivePath: null,
  };
  const job: OutboxEffect = {
    kind: "outbox",
    channel: "worktree_job",
    target: event.agentId,
    payload: { agentId: event.agentId },
    nextAt: now,
  };
  return {
    state: withAgent(state, agent),
    effects: [deadlineTimer(agent), job],
  };
}

/** Its session runs in a terminal, new or resumed: `spawning` until its SessionStart,
 * which must come within the spawn timeout. */
export function reduceAgentStarted(
  state: DomainState,
  event: Started,
  now: number,
  timings: AgentTimings,
): ReduceResult {
  const agent = state.agents.get(event.agentId);
  if (agent === undefined) return unchanged(state);
  if (agent.state !== "spawning" && agent.state !== "lost") return unchanged(state);
  const started: Agent = {
    ...agent,
    terminalId: event.terminalId,
    sessionId: event.sessionId,
    heldBy: null,
    declaration: null,
    stopBlocked: false,
    start: { spaceId: event.spaceId, launch: event.launch, argv: event.argv },
  };
  const line = `session starting in ${event.terminalId}`;
  return settle(
    state,
    agent,
    enter(started, "spawning", now, line, now + timings.spawnMs),
  );
}

/** Closed: no longer supervised; its row stays, with where its transcript went. */
export function reduceAgentClosed(
  state: DomainState,
  event: Closed,
  now: number,
): ReduceResult {
  const agent = state.agents.get(event.agentId);
  if (agent === undefined || isFinal(agent.state)) return unchanged(state);
  const closed: Agent = {
    ...enter(agent, "closed", now, "closed"),
    releasedAt: now,
    archivePath: event.archivePath,
  };
  return settle(state, agent, closed);
}

export function reduceAgentReleased(
  state: DomainState,
  agentId: string,
  now: number,
): ReduceResult {
  const agent = state.agents.get(agentId);
  if (agent === undefined || isFinal(agent.state)) return unchanged(state);
  const released = { ...enter(agent, "released", now, "released"), releasedAt: now };
  return settle(state, agent, released);
}

/** A new name changes nothing about the agent's state, so its version stays: a timer
 * keyed by it must not go stale because someone relabelled the agent. */
export function reduceAgentRenamed(
  state: DomainState,
  agentId: string,
  name: string,
): ReduceResult {
  const agent = state.agents.get(agentId);
  if (agent === undefined || agent.name === name) return unchanged(state);
  return { state: withAgent(state, { ...agent, name }), effects: [] };
}

export function reduceAgentObserved(
  state: DomainState,
  agentId: string,
  signal: AgentSignal,
  now: number,
  timings: AgentTimings,
): ReduceResult {
  const agent = state.agents.get(agentId);
  if (agent === undefined) return unchanged(state);
  return settle(state, agent, nextAgent(agent, signal, now, timings));
}

/** The worktree job or the session start took too long: the agent is lost, and its
 * orchestrator hears at once. */
function spawnTimedOut(state: DomainState, agent: Agent, step: WakeStep): ReduceResult {
  const why =
    agent.terminalId === ""
      ? "lost: its worktree was not ready in time"
      : `lost: no SessionStart from ${agent.terminalId} in time`;
  const lost = enter(agent, "lost", step.now, why);
  const settled = settle(state, agent, lost);
  const woken = raiseWake(
    settled.state,
    {
      orchestratorId: lost.orchestratorId,
      entity: entityKey("agent", lost.id),
      entityVersion: lost.version,
      reason: lost.state,
      body: agentWakeText(lost),
    },
    step,
  );
  return { state: woken.state, effects: [...settled.effects, ...woken.effects] };
}

/** A deadline passed while the agent was still in the state that set it: wake its
 * orchestrator. While a person is talking to the agent the deadline moves to the end of
 * their window instead, unless the agent ended its turn with a declaration. */
export function reduceAgentDeadline(
  state: DomainState,
  agentId: string,
  step: WakeStep,
): ReduceResult {
  const agent = state.agents.get(agentId);
  if (agent === undefined || !hasDeadline(agent.state)) return unchanged(state);
  if (agent.state === "spawning") return spawnTimedOut(state, agent, step);
  if (isPersonActive(agent, step.now) && agent.endedWith === null) {
    const later: TimerEffect = {
      ...deadlineTimer(agent),
      dueAt: agent.personActiveUntil ?? step.now,
    };
    return { state, effects: [later] };
  }
  if (isAgentOwned(agent.state)) return handBack(state, agent, step);
  return raiseWake(
    state,
    {
      orchestratorId: agent.orchestratorId,
      entity: entityKey("agent", agent.id),
      entityVersion: agent.version,
      reason: agent.state,
      body: agentWakeText(agent),
    },
    step,
  );
}

/** The agent's own deadline passed (`background`, `waiting_external`): the agent is
 * `turn_ended` from now on, which the orchestrator owns, so it has no deadline of its
 * own left to pass again. The wake is raised here for the new version; the deadline
 * timer `turn_ended` gets is the backstop and finds the same wake. */
function handBack(state: DomainState, agent: Agent, step: WakeStep): ReduceResult {
  const overdue = enter(
    { ...agent, expectation: null, declaration: null },
    "turn_ended",
    step.now,
    overdueLine(agent),
  );
  const settled = settle(state, agent, overdue);
  const woken = raiseWake(
    settled.state,
    {
      orchestratorId: overdue.orchestratorId,
      entity: entityKey("agent", overdue.id),
      entityVersion: overdue.version,
      reason: agent.state,
      body: agentWakeText(overdue),
    },
    step,
  );
  return { state: woken.state, effects: [...settled.effects, ...woken.effects] };
}
