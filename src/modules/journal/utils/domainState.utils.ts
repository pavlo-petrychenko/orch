import type { Agent } from "@/modules/journal/entities/agent.entity.ts";
import type { Grant } from "@/modules/journal/entities/grant.entity.ts";
import type { Message } from "@/modules/journal/entities/message.entity.ts";
import type { Orchestrator } from "@/modules/journal/entities/orchestrator.entity.ts";
import type { QueueEvent } from "@/modules/journal/entities/queueEvent.entity.ts";
import { type Lock, lockKey } from "@/modules/journal/entities/resourceLock.entity.ts";
import type { TerminalRest } from "@/modules/journal/entities/terminalRest.entity.ts";
import { byAge, isOpen, type Wake } from "@/modules/journal/entities/wake.entity.ts";
import {
  idleChain,
  type WakeChain,
} from "@/modules/journal/entities/wakeChain.entity.ts";
import type { DomainEvent } from "@/modules/journal/schemas/domainEvent.schema.ts";
import type { DomainState } from "@/modules/journal/types/journal.typedefs.ts";
import { entityKey } from "@/modules/journal/utils/entityKey.utils.ts";

export function emptyState(): DomainState {
  return {
    orchestrators: new Map(),
    chains: new Map(),
    wakes: new Map(),
    terminals: new Map(),
    agents: new Map(),
    events: new Map(),
    messages: new Map(),
    grants: new Map(),
    locks: new Map(),
  };
}

function put<T>(
  entries: ReadonlyMap<string, T>,
  key: string,
  value: T,
): ReadonlyMap<string, T> {
  return new Map(entries).set(key, value);
}

export function withOrchestrator(
  state: DomainState,
  orchestrator: Orchestrator,
): DomainState {
  return {
    ...state,
    orchestrators: put(state.orchestrators, orchestrator.id, orchestrator),
  };
}

export function withChain(state: DomainState, chain: WakeChain): DomainState {
  return { ...state, chains: put(state.chains, chain.orchestratorId, chain) };
}

export function withWakes(state: DomainState, wakes: readonly Wake[]): DomainState {
  const next = new Map(state.wakes);
  for (const wake of wakes) next.set(wake.id, wake);
  return { ...state, wakes: next };
}

export function withTerminal(state: DomainState, terminal: TerminalRest): DomainState {
  return { ...state, terminals: put(state.terminals, terminal.terminalId, terminal) };
}

export function withAgent(state: DomainState, agent: Agent): DomainState {
  return { ...state, agents: put(state.agents, agent.id, agent) };
}

export function withQueueEvent(state: DomainState, event: QueueEvent): DomainState {
  return { ...state, events: put(state.events, event.id, event) };
}

export function withMessages(
  state: DomainState,
  messages: readonly Message[],
): DomainState {
  const next = new Map(state.messages);
  for (const message of messages) next.set(message.id, message);
  return { ...state, messages: next };
}

export function withGrant(state: DomainState, grant: Grant): DomainState {
  return { ...state, grants: put(state.grants, grant.id, grant) };
}

export function withLock(state: DomainState, lock: Lock): DomainState {
  return {
    ...state,
    locks: put(state.locks, lockKey(lock.orchestratorId, lock.name), lock),
  };
}

export function chainOf(state: DomainState, orchestratorId: string): WakeChain {
  return state.chains.get(orchestratorId) ?? idleChain(orchestratorId);
}

/** Every wake of the orchestrator nobody acked yet, oldest first. */
export function openWakesOf(state: DomainState, orchestratorId: string): readonly Wake[] {
  return [...state.wakes.values()]
    .filter((wake) => wake.orchestratorId === orchestratorId && isOpen(wake))
    .toSorted(byAge);
}

/** Open wakes no batch has carried yet. */
export function pendingWakesOf(
  state: DomainState,
  orchestratorId: string,
): readonly Wake[] {
  return openWakesOf(state, orchestratorId).filter((wake) => wake.deliveredAt === null);
}

/** The key of the entity an event is about, for the log's `entity` column. */
export function entityOfEvent(event: DomainEvent): string {
  switch (event.type) {
    case "OrchestratorRegistered":
    case "WakeRaised":
    case "WakesFlushDue":
    case "WakeChainDue":
    case "OrchestratorTerminalLost":
    case "OrchestratorRenamed":
    case "OrchestratorCreated":
    case "OrchestratorStarted":
    case "OrchestratorStartFailed":
    case "OrchestratorArchived":
    case "OrchestratorClosed":
      return entityKey("orch", event.orchestratorId);
    case "WakeMeRequested":
    case "WakeMeFired":
      return entityKey("orch", event.orchestratorId ?? "none");
    case "WakesAcked":
      return entityKey("wake", event.wakeIds[0] ?? "none");
    case "TerminalBusy":
    case "TerminalAtRest":
    case "PersonActive":
      return entityKey("terminal", event.terminalId);
    case "AgentAdopted":
    case "AgentReleased":
    case "AgentRenamed":
    case "AgentObserved":
    case "AgentDeadlineDue":
    case "AgentSpawnRequested":
    case "AgentStarted":
    case "AgentClosed":
      return entityKey("agent", event.agentId);
    case "EventCreated":
    case "EventUpdated":
    case "EventReopened":
    case "EventAnswered":
    case "AnswerDelivered":
    case "AnswerKeptOpen":
    case "EventResolved":
    case "EventExpired":
    case "EventSnoozed":
    case "EventSnoozeDue":
    case "EventStaleDue":
    case "EventKept":
    case "EventRemoveDue":
    case "EventPingDue":
    case "EventAsked":
    case "AskDelivered":
    case "EventHandedBack":
    case "EventHandBackDue":
      return entityKey("event", event.eventId);
    case "EventsReassigned":
      return entityKey("agent", event.toAgentId);
    case "EventDigestDue":
      return entityKey("digest", event.day);
    case "MessageSent":
    case "GrantRecorded":
      return entityKey("orch", event.orchestratorId);
    case "MessageDelivered":
      return entityKey("message", event.messageId);
    case "LockRequested":
    case "LockReleased":
    case "LockExpiryDue":
      return entityKey("lock", lockKey(event.orchestratorId, event.name));
  }
}
