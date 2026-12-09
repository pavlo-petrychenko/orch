import type { QueueEvent } from "@/modules/journal/entities/queueEvent.entity.ts";
import type {
  EventTimings,
  TimerEffect,
} from "@/modules/journal/types/journal.typedefs.ts";
import { entityKey } from "@/modules/journal/utils/entityKey.utils.ts";

function timer(
  event: QueueEvent,
  timerKind: TimerEffect["timerKind"],
  dueAt: number,
  fired: TimerEffect["event"],
): TimerEffect {
  return {
    kind: "timer",
    timerKind,
    dueAt,
    entity: entityKey("event", event.id),
    entityVersion: event.version,
    event: fired,
  };
}

/** `general` events go stale sooner than the rest: nothing ever waits on them. */
export function staleAfterMs(event: QueueEvent, timings: EventTimings): number {
  return event.kind === "general" ? timings.staleGeneralMs : timings.staleOtherMs;
}

/** The next Telegram ping is due `(pings + 1)` intervals after the event was raised,
 * so an agent that keeps updating its event cannot hold the ping back; never sooner
 * than one interval after the last ping, so a long snooze cannot spend both pings at
 * once when it ends. Null when no ping is left or the priority has none (P3 goes into
 * the digest). */
export function nextPingAt(
  event: QueueEvent,
  now: number,
  timings: EventTimings,
): number | null {
  const interval = timings.pingAfterMs[event.priority];
  if (interval === null || event.pings >= timings.maxPings) return null;
  const spaced = event.lastPingAt === null ? now : event.lastPingAt + interval;
  return Math.max(now, spaced, event.createdAt + (event.pings + 1) * interval);
}

/** The timers that guard the state an event has just entered, each keyed by the event's
 * new version: an open event may go stale and may ping; a handed-back one may go stale
 * and wakes its orchestrator when it sits too long, but never pings; a snoozed one
 * wakes; a stale one is removed; every other state has none. */
export function eventTimers(
  event: QueueEvent,
  now: number,
  timings: EventTimings,
): readonly TimerEffect[] {
  const fired = { eventId: event.id };
  switch (event.state) {
    case "open": {
      const ping = nextPingAt(event, now, timings);
      return [
        timer(event, "event.stale", event.touchedAt + staleAfterMs(event, timings), {
          type: "EventStaleDue",
          ...fired,
        }),
        ...(ping === null
          ? []
          : [timer(event, "event.ping", ping, { type: "EventPingDue", ...fired })]),
      ];
    }
    case "handed_back":
      return [
        timer(event, "event.stale", event.touchedAt + staleAfterMs(event, timings), {
          type: "EventStaleDue",
          ...fired,
        }),
        timer(event, "event.handback", now + timings.handedBackWakeMs, {
          type: "EventHandBackDue",
          ...fired,
        }),
      ];
    case "snoozed":
      return [
        timer(event, "event.snooze", event.snoozedUntil ?? now, {
          type: "EventSnoozeDue",
          ...fired,
        }),
      ];
    case "stale":
      return [
        timer(event, "event.remove", event.staleRemoveAt ?? now, {
          type: "EventRemoveDue",
          ...fired,
        }),
      ];
    case "answered":
    case "resolved":
    case "expired":
      return [];
  }
}

/** The next ping of the same version, set when a ping fires. */
export function nextPingTimer(
  event: QueueEvent,
  now: number,
  timings: EventTimings,
): readonly TimerEffect[] {
  const due = nextPingAt(event, now, timings);
  return due === null
    ? []
    : [timer(event, "event.ping", due, { type: "EventPingDue", eventId: event.id })];
}

/** Who an `answer` outbox row is for: the agent if one raised the event, else the
 * orchestrator. */
export function answerTarget(event: QueueEvent): string {
  return event.agentId === null
    ? `orch:${event.orchestratorId}`
    : `agent:${event.agentId}`;
}
