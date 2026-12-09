import {
  AGENT_FINAL_STATES,
  BLOCKING_EVENT_KINDS,
  MAX_DIGEST_ITEMS,
  MS_PER_HOUR,
} from "@/modules/journal/constants/journal.constants.ts";
import {
  byPriorityThenAge,
  isAnswerable,
  isFinalEvent,
  isUnanswered,
  type QueueEvent,
} from "@/modules/journal/entities/queueEvent.entity.ts";
import type {
  DomainEvent,
  TelegramPayload,
} from "@/modules/journal/schemas/domainEvent.schema.ts";
import type {
  DomainState,
  EventTimings,
  OutboxEffect,
  ReduceResult,
  TimerEffect,
} from "@/modules/journal/types/journal.typedefs.ts";
import { withQueueEvent } from "@/modules/journal/utils/domainState.utils.ts";
import { entityKey } from "@/modules/journal/utils/entityKey.utils.ts";
import {
  answerTarget,
  eventTimers,
  nextPingTimer,
} from "@/modules/journal/utils/queueEventTimers.utils.ts";

import { raiseWake, type WakeStep } from "./ackChain.reducer.ts";

type Of<T extends DomainEvent["type"]> = Extract<DomainEvent, { type: T }>;

/** Every domain event that is about the queue. */
export type QueueDomainEvent =
  | Of<"EventCreated">
  | Of<"EventUpdated">
  | Of<"EventReopened">
  | Of<"EventAnswered">
  | Of<"AnswerDelivered">
  | Of<"AnswerKeptOpen">
  | Of<"EventResolved">
  | Of<"EventExpired">
  | Of<"EventSnoozed">
  | Of<"EventSnoozeDue">
  | Of<"EventStaleDue">
  | Of<"EventKept">
  | Of<"EventRemoveDue">
  | Of<"EventPingDue">
  | Of<"EventAsked">
  | Of<"AskDelivered">
  | Of<"EventHandedBack">
  | Of<"EventsReassigned">
  | Of<"EventDigestDue">;

const NOTHING = (state: DomainState): ReduceResult => ({ state, effects: [] });
const TELEGRAM_TARGET = "default";

/** Enters a new version of `next`: the timers of its state are scheduled for it, and the
 * ones of the previous version go stale on their own. */
function entered(
  state: DomainState,
  next: QueueEvent,
  now: number,
  timings: EventTimings,
  more: readonly OutboxEffect[] = [],
): ReduceResult {
  const versioned = { ...next, version: next.version + 1, updatedAt: now };
  return {
    state: withQueueEvent(state, versioned),
    effects: [...eventTimers(versioned, now, timings), ...more],
  };
}

/** A change that is not a new state: an Ask message, a ping. Timers keep their version. */
function touched(
  state: DomainState,
  next: QueueEvent,
  now: number,
  effects: readonly (TimerEffect | OutboxEffect)[] = [],
): ReduceResult {
  return { state: withQueueEvent(state, { ...next, updatedAt: now }), effects };
}

function answerRow(event: QueueEvent, askId: string | null, now: number): OutboxEffect {
  return {
    kind: "outbox",
    channel: "deliver_message",
    target: answerTarget(event),
    payload: { kind: "event", eventId: event.id, askId },
    nextAt: now,
  };
}

/** A line for the person on an Ask thread goes to Telegram when the event is in the chat; the
 * channel drops the row when it is not. */
function askReplyRow(eventId: string, askId: string, now: number): OutboxEffect {
  const payload: TelegramPayload = { kind: "ask_reply", eventId, askId };
  return {
    kind: "outbox",
    channel: "telegram",
    target: TELEGRAM_TARGET,
    payload,
    nextAt: now,
  };
}

function created(
  state: DomainState,
  event: Of<"EventCreated">,
  now: number,
  timings: EventTimings,
): ReduceResult {
  if (state.events.has(event.eventId)) return NOTHING(state);
  const fyi = event.kind === "fyi";
  const born: QueueEvent = {
    id: event.eventId,
    kind: event.kind,
    priority: event.priority,
    title: event.title,
    line: event.line,
    blocks: event.blocks,
    orchestratorId: event.orchestratorId,
    agentId: event.agentId,
    terminalId: event.terminalId,
    createdBy: event.createdBy,
    dedupeKey: event.dedupeKey,
    permission: event.permission,
    plan: event.plan ?? null,
    state: fyi ? "resolved" : "open",
    version: 0,
    snoozedUntil: null,
    staleAt: null,
    staleRemoveAt: null,
    answer: null,
    resolution: fyi ? { by: event.createdBy, reason: "fyi", at: now } : null,
    asks: [],
    pings: 0,
    lastPingAt: null,
    touchedAt: now,
    createdAt: now,
    updatedAt: now,
  };
  return entered(state, born, now, timings);
}

function updated(
  state: DomainState,
  found: QueueEvent,
  event: Of<"EventUpdated">,
  now: number,
  timings: EventTimings,
): ReduceResult {
  const wasHandedBack = found.state === "handed_back";
  if (!isUnanswered(found) && !wasHandedBack) return NOTHING(state);
  const wasStale = found.state === "stale";
  return entered(
    state,
    {
      ...found,
      title: event.title ?? found.title,
      line: event.line ?? found.line,
      priority: event.priority ?? found.priority,
      blocks: event.blocks ?? found.blocks,
      plan: event.plan ?? found.plan,
      state: wasStale || wasHandedBack ? "open" : found.state,
      staleAt: wasStale ? null : found.staleAt,
      staleRemoveAt: wasStale ? null : found.staleRemoveAt,
      // A re-ask is a new question to the person: its pings start over, so the person hears of it.
      pings: wasHandedBack ? 0 : found.pings,
      lastPingAt: wasHandedBack ? null : found.lastPingAt,
      touchedAt: now,
    },
    now,
    timings,
  );
}

/** A plan sent back for changes and submitted again: the same event, open, with the new
 * version. Only that case reopens; a plan that was approved or deleted stays closed. */
function reopenedPlan(
  state: DomainState,
  found: QueueEvent,
  event: Of<"EventReopened">,
  now: number,
  timings: EventTimings,
): ReduceResult {
  const sentBack =
    found.kind === "plan_review" &&
    found.state === "resolved" &&
    found.plan?.status === "changes_requested";
  if (!sentBack) return NOTHING(state);
  return entered(
    state,
    {
      ...found,
      title: event.title,
      line: event.line,
      blocks: event.blocks,
      plan: event.plan,
      state: "open",
      answer: null,
      resolution: null,
      snoozedUntil: null,
      staleAt: null,
      staleRemoveAt: null,
      pings: 0,
      lastPingAt: null,
      touchedAt: now,
    },
    now,
    timings,
  );
}

/** Only `general` closes at once: "got it" is all it asks, unless the person keeps it open. A
 * permission is delivered by the hook that waits for it, so it has no row to type. A
 * handed-back event still takes an answer: The person may decide while the agent works. */
function answered(
  state: DomainState,
  found: QueueEvent,
  event: Of<"EventAnswered">,
  now: number,
  timings: EventTimings,
): ReduceResult {
  if (!isAnswerable(found)) return NOTHING(state);
  const answer = { ...event.answer, at: now, deliveredAt: null, via: null };
  if (found.kind === "general" && event.answer.keepOpen !== true) {
    const resolution = { by: event.answer.by, reason: "got it", at: now };
    return entered(
      state,
      { ...found, state: "resolved", answer, resolution },
      now,
      timings,
    );
  }
  const rows = found.kind === "permission" ? [] : [answerRow(found, null, now)];
  return entered(state, { ...found, state: "answered", answer }, now, timings, rows);
}

/** Only an answer that has not reached the agent can still be taken back as work. */
function keptOpen(
  state: DomainState,
  found: QueueEvent,
  now: number,
  timings: EventTimings,
): ReduceResult {
  const { answer } = found;
  if (found.state !== "answered" || answer === null) return NOTHING(state);
  if (answer.deliveredAt !== null || answer.keepOpen === true) return NOTHING(state);
  return entered(
    state,
    { ...found, answer: { ...answer, keepOpen: true } },
    now,
    timings,
  );
}

function delivered(
  state: DomainState,
  found: QueueEvent,
  event: Of<"AnswerDelivered">,
  now: number,
  timings: EventTimings,
): ReduceResult {
  if (found.state !== "answered" || found.answer === null) return NOTHING(state);
  const reached = { ...found.answer, deliveredAt: now, via: event.via };
  if (found.answer.keepOpen === true) {
    return entered(
      state,
      { ...found, state: "handed_back", answer: reached, touchedAt: now },
      now,
      timings,
    );
  }
  return entered(
    state,
    {
      ...found,
      state: "resolved",
      answer: reached,
      resolution: {
        by: event.via === "hook" ? "hook" : "agent",
        reason: `answer delivered (${event.via})`,
        at: now,
      },
    },
    now,
    timings,
  );
}

/** The person handed the event back with an Ask, or the agent took their words as work: it
 * leaves their queue but stays live until it is asked again or resolved. */
function handedBack(
  state: DomainState,
  found: QueueEvent,
  now: number,
  timings: EventTimings,
): ReduceResult {
  if (!isUnanswered(found)) return NOTHING(state);
  return entered(
    state,
    {
      ...found,
      state: "handed_back",
      snoozedUntil: null,
      staleAt: null,
      staleRemoveAt: null,
      touchedAt: now,
    },
    now,
    timings,
  );
}

/** Who works on a handed-back event, in words for a wake or a card. */
function holderOf(state: DomainState, event: QueueEvent): string {
  if (event.agentId === null) return "you";
  return state.agents.get(event.agentId)?.name ?? event.agentId;
}

/** An event sat handed back too long: its orchestrator is woken once for this version,
 * to re-ask the person or resolve it. */
export function reduceHandBackDue(
  state: DomainState,
  eventId: string,
  step: WakeStep & { readonly timings: EventTimings },
): ReduceResult {
  const found = state.events.get(eventId);
  if (found?.state !== "handed_back") return NOTHING(state);
  const hours = Math.round(step.timings.handedBackWakeMs / MS_PER_HOUR);
  return raiseWake(
    state,
    {
      orchestratorId: found.orchestratorId,
      entity: entityKey("event", found.id),
      entityVersion: found.version,
      reason: "handed_back",
      body: `event ${found.id} ("${found.title}") has been handed back to ${holderOf(state, found)} for ${hours}h. When the work is done, re-ask the user with orch_event_update (new blocks or options), or resolve it with orch_event_resolve.`,
    },
    step,
  );
}

function snoozed(
  state: DomainState,
  found: QueueEvent,
  event: Of<"EventSnoozed">,
  now: number,
  timings: EventTimings,
): ReduceResult {
  if (!isUnanswered(found)) return NOTHING(state);
  return entered(
    state,
    {
      ...found,
      state: "snoozed",
      snoozedUntil: event.until,
      staleAt: null,
      staleRemoveAt: null,
    },
    now,
    timings,
  );
}

function reopened(
  state: DomainState,
  found: QueueEvent,
  now: number,
  timings: EventTimings,
): ReduceResult {
  return entered(
    state,
    {
      ...found,
      state: "open",
      snoozedUntil: null,
      staleAt: null,
      staleRemoveAt: null,
      touchedAt: now,
    },
    now,
    timings,
  );
}

function wentStale(
  state: DomainState,
  found: QueueEvent,
  now: number,
  timings: EventTimings,
): ReduceResult {
  return entered(
    state,
    {
      ...found,
      state: "stale",
      staleAt: now,
      staleRemoveAt: now + timings.removeAfterMs,
    },
    now,
    timings,
  );
}

/** A stale event nobody kept goes away. Whoever raised it is told, or it would wait for
 * an answer that can no longer come. */
function removed(
  state: DomainState,
  found: QueueEvent,
  now: number,
  timings: EventTimings,
): ReduceResult {
  const notice = BLOCKING_EVENT_KINDS.includes(found.kind)
    ? [answerRow(found, null, now)]
    : [];
  return entered(
    state,
    {
      ...found,
      state: "expired",
      resolution: { by: "timer", reason: "stale and not kept", at: now },
    },
    now,
    timings,
    notice,
  );
}

function ping(
  state: DomainState,
  found: QueueEvent,
  now: number,
  timings: EventTimings,
): ReduceResult {
  if (found.state !== "open" || found.pings >= timings.maxPings) return NOTHING(state);
  const next = { ...found, pings: found.pings + 1, lastPingAt: now };
  const payload: TelegramPayload = {
    kind: "event_ping",
    eventId: found.id,
    eventKind: found.kind,
    priority: found.priority,
    title: found.title,
    line: found.line,
    orchestratorId: found.orchestratorId,
    agentId: found.agentId,
    pingNo: next.pings,
    createdAt: found.createdAt,
  };
  const row: OutboxEffect = {
    kind: "outbox",
    channel: "telegram",
    target: TELEGRAM_TARGET,
    payload,
    nextAt: now,
  };
  return touched(state, next, now, [row, ...nextPingTimer(next, now, timings)]);
}

function asked(
  state: DomainState,
  found: QueueEvent,
  event: Of<"EventAsked">,
  now: number,
): ReduceResult {
  if (isFinalEvent(found) || found.asks.some((ask) => ask.id === event.message.id)) {
    return NOTHING(state);
  }
  const toPerson = event.message.to === "person";
  const message = { ...event.message, at: now, deliveredAt: toPerson ? now : null };
  const next = { ...found, asks: [...found.asks, message] };
  const row = toPerson
    ? askReplyRow(found.id, message.id, now)
    : answerRow(found, message.id, now);
  return touched(state, next, now, [row]);
}

function askDelivered(
  state: DomainState,
  found: QueueEvent,
  event: Of<"AskDelivered">,
  now: number,
): ReduceResult {
  const message = found.asks.find((ask) => ask.id === event.askId);
  if (message === undefined || message.deliveredAt !== null) return NOTHING(state);
  const asks = found.asks.map((ask) =>
    ask.id === event.askId ? { ...ask, deliveredAt: now } : ask,
  );
  return touched(state, { ...found, asks }, now);
}

/** What the new owner of an event still has to be told: an answer not yet delivered and
 * the Ask messages for the agent that no one has read. The rows of the old owner are
 * dropped, since that agent is gone. */
function handoverRows(event: QueueEvent, now: number): readonly OutboxEffect[] {
  const answer =
    event.state === "answered" &&
    event.kind !== "permission" &&
    event.answer?.deliveredAt === null
      ? [answerRow(event, null, now)]
      : [];
  const asks = event.asks
    .filter((ask) => ask.to === "agent" && ask.deliveredAt === null)
    .map((ask) => answerRow(event, ask.id, now));
  return [...answer, ...asks];
}

/** A released or closed agent's live events, with their Ask threads, go to the live agent
 * of the same orchestrator that took its place. Nothing else about an event moves: ids,
 * versions and timers stay, and so does the dedupe key a plan follows. */
function reassigned(
  state: DomainState,
  event: Of<"EventsReassigned">,
  now: number,
): ReduceResult {
  const from = state.agents.get(event.fromAgentId);
  const to = state.agents.get(event.toAgentId);
  const valid =
    from !== undefined &&
    to !== undefined &&
    from.id !== to.id &&
    from.orchestratorId === to.orchestratorId &&
    AGENT_FINAL_STATES.includes(from.state) &&
    !AGENT_FINAL_STATES.includes(to.state);
  if (!valid) return NOTHING(state);
  let next = state;
  const effects: OutboxEffect[] = [];
  for (const found of state.events.values()) {
    if (found.agentId !== from.id || isFinalEvent(found)) continue;
    const moved = { ...found, agentId: to.id, updatedAt: now };
    next = withQueueEvent(next, moved);
    effects.push(...handoverRows(moved, now));
  }
  return { state: next, effects };
}

/** One message with every open P3 event, once a day; none when nothing is open. */
function digest(
  state: DomainState,
  event: Of<"EventDigestDue">,
  now: number,
): ReduceResult {
  const open = [...state.events.values()]
    .filter((candidate) => candidate.state === "open" && candidate.priority === 3)
    .toSorted(byPriorityThenAge);
  if (open.length === 0) return NOTHING(state);
  const payload: TelegramPayload = {
    kind: "digest",
    day: event.day,
    total: open.length,
    items: open.slice(0, MAX_DIGEST_ITEMS).map((candidate) => ({
      eventId: candidate.id,
      eventKind: candidate.kind,
      title: candidate.title,
      orchestratorId: candidate.orchestratorId,
      agentId: candidate.agentId,
      createdAt: candidate.createdAt,
    })),
  };
  const row: OutboxEffect = {
    kind: "outbox",
    channel: "telegram",
    target: TELEGRAM_TARGET,
    payload,
    nextAt: now,
  };
  return { state, effects: [row] };
}

/** The queue's lifecycle, one pure function: `open` to `answered` to `resolved`, plus
 * `snoozed`, `stale`, `handed_back` and `expired`. An event that does not apply to the event's state
 * (a second answer, a timer for a version that moved on) changes nothing. */
export function reduceQueueEvent(
  state: DomainState,
  event: QueueDomainEvent,
  now: number,
  timings: EventTimings,
): ReduceResult {
  if (event.type === "EventDigestDue") return digest(state, event, now);
  if (event.type === "EventCreated") return created(state, event, now, timings);
  if (event.type === "EventsReassigned") return reassigned(state, event, now);
  const found = state.events.get(event.eventId);
  if (found === undefined) return NOTHING(state);
  switch (event.type) {
    case "EventUpdated":
      return updated(state, found, event, now, timings);
    case "EventReopened":
      return reopenedPlan(state, found, event, now, timings);
    case "EventAnswered":
      return answered(state, found, event, now, timings);
    case "AnswerKeptOpen":
      return keptOpen(state, found, now, timings);
    case "AnswerDelivered":
      return delivered(state, found, event, now, timings);
    case "EventResolved":
      if (isFinalEvent(found)) return NOTHING(state);
      return entered(
        state,
        {
          ...found,
          plan: event.plan ?? found.plan,
          state: "resolved",
          resolution: { by: event.by, reason: event.reason, at: now },
        },
        now,
        timings,
      );
    case "EventExpired":
      if (isFinalEvent(found)) return NOTHING(state);
      return entered(
        state,
        {
          ...found,
          state: "expired",
          resolution: { by: event.by, reason: event.reason, at: now },
        },
        now,
        timings,
      );
    case "EventSnoozed":
      return snoozed(state, found, event, now, timings);
    case "EventSnoozeDue":
      return found.state === "snoozed"
        ? reopened(state, found, now, timings)
        : NOTHING(state);
    case "EventStaleDue":
      return found.state === "open" || found.state === "handed_back"
        ? wentStale(state, found, now, timings)
        : NOTHING(state);
    case "EventKept":
      return found.state === "stale"
        ? reopened(state, found, now, timings)
        : NOTHING(state);
    case "EventRemoveDue":
      return found.state === "stale"
        ? removed(state, found, now, timings)
        : NOTHING(state);
    case "EventPingDue":
      return ping(state, found, now, timings);
    case "EventAsked":
      return asked(state, found, event, now);
    case "AskDelivered":
      return askDelivered(state, found, event, now);
    case "EventHandedBack":
      return handedBack(state, found, now, timings);
  }
}
