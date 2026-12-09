import type {
  DomainState,
  JournalTimings,
  ReduceResult,
  StoredEvent,
} from "@/modules/journal/types/journal.typedefs.ts";

import {
  ackWakes,
  advanceChain,
  fireWakeMe,
  flushWakes,
  raiseWake,
  requestWakeMe,
  type WakeStep,
} from "./ackChain.reducer.ts";
import {
  reduceAgentAdopted,
  reduceAgentClosed,
  reduceAgentDeadline,
  reduceAgentObserved,
  reduceAgentReleased,
  reduceAgentRenamed,
  reduceAgentSpawnRequested,
  reduceAgentStarted,
} from "./agent.reducer.ts";
import {
  reduceGrantRecorded,
  reduceMessageDelivered,
  reduceMessageSent,
} from "./messaging.reducer.ts";
import {
  reduceOrchestratorArchived,
  reduceOrchestratorClosed,
  reduceOrchestratorCreated,
  reduceOrchestratorRegistered,
  reduceOrchestratorRenamed,
  reduceOrchestratorStartFailed,
  reduceOrchestratorStarted,
  reduceOrchestratorTerminalLost,
} from "./orchestrator.reducer.ts";
import { reduceHandBackDue, reduceQueueEvent } from "./queueEvent.reducer.ts";
import {
  reduceAgentLeft,
  reduceLockExpired,
  reduceLockReleased,
  reduceLockRequested,
} from "./resourceLock.reducer.ts";
import { reduceTerminalRest } from "./terminalRest.reducer.ts";

/** An agent that is released or closed gives up its locks and its places in line. */
function leavingLocks(
  first: ReduceResult,
  agentId: string,
  step: { readonly seq: number; readonly now: number },
): ReduceResult {
  const left = reduceAgentLeft(first.state, agentId, step);
  return { state: left.state, effects: [...first.effects, ...left.effects] };
}

/** The one entry point from an event to its consequences: the next state, plus the
 * timers and outbox rows to schedule. Pure: everything it needs is in its arguments,
 * and every id it makes derives from `stored.seq`. */
export function reduce(
  state: DomainState,
  stored: StoredEvent,
  now: number,
  timings: JournalTimings,
): ReduceResult {
  const step: WakeStep = { seq: stored.seq, now, timings };
  const event = stored.event;
  switch (event.type) {
    case "OrchestratorRegistered":
      return reduceOrchestratorRegistered(state, event, now);
    case "WakeRaised":
      return raiseWake(state, event, step);
    case "WakeMeRequested":
      return requestWakeMe(state, event.orchestratorId, event.reason, event.dueAt, step);
    case "WakeMeFired":
      return fireWakeMe(
        state,
        event.orchestratorId,
        event.reason,
        event.requestSeq,
        step,
      );
    case "WakesFlushDue":
      return flushWakes(state, event.orchestratorId, step);
    case "WakeChainDue":
      return advanceChain(state, event.orchestratorId, step);
    case "WakesAcked":
      return ackWakes(state, event.wakeIds, step);
    case "TerminalBusy":
      return reduceTerminalRest(state, event.terminalId, "busy", now);
    case "TerminalAtRest":
      return reduceTerminalRest(state, event.terminalId, "at_rest", now);
    case "PersonActive":
      return { state, effects: [] };
    case "OrchestratorTerminalLost":
      return reduceOrchestratorTerminalLost(state, event, now);
    case "AgentAdopted":
      return reduceAgentAdopted(state, event, now);
    case "AgentReleased":
      return leavingLocks(reduceAgentReleased(state, event.agentId, now), event.agentId, {
        seq: stored.seq,
        now,
      });
    case "AgentRenamed":
      return reduceAgentRenamed(state, event.agentId, event.name);
    case "OrchestratorRenamed":
      return reduceOrchestratorRenamed(state, event.orchestratorId, event.name, now);
    case "AgentObserved":
      return reduceAgentObserved(state, event.agentId, event.signal, now, timings);
    case "AgentDeadlineDue":
      return reduceAgentDeadline(state, event.agentId, step);
    case "OrchestratorCreated":
      return reduceOrchestratorCreated(state, event, now);
    case "OrchestratorStarted":
      return reduceOrchestratorStarted(state, event, now);
    case "OrchestratorStartFailed":
      return reduceOrchestratorStartFailed(state, event, now);
    case "OrchestratorArchived":
      return reduceOrchestratorArchived(state, event.orchestratorId, now);
    case "OrchestratorClosed":
      return reduceOrchestratorClosed(state, event.orchestratorId, now);
    case "AgentSpawnRequested":
      return reduceAgentSpawnRequested(state, event, now, timings);
    case "AgentStarted":
      return reduceAgentStarted(state, event, now, timings);
    case "AgentClosed":
      return leavingLocks(reduceAgentClosed(state, event, now), event.agentId, {
        seq: stored.seq,
        now,
      });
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
    case "EventsReassigned":
    case "EventDigestDue":
      return reduceQueueEvent(state, event, now, timings);
    case "EventHandBackDue":
      return reduceHandBackDue(state, event.eventId, { seq: stored.seq, now, timings });
    case "MessageSent":
      return reduceMessageSent(state, event, stored.seq, now);
    case "MessageDelivered":
      return reduceMessageDelivered(state, event, now);
    case "GrantRecorded":
      return reduceGrantRecorded(state, event, stored.seq, now);
    case "LockRequested":
      return reduceLockRequested(state, event, { seq: stored.seq, now });
    case "LockReleased":
      return reduceLockReleased(state, event, { seq: stored.seq, now });
    case "LockExpiryDue":
      return reduceLockExpired(state, event, { seq: stored.seq, now });
  }
}
