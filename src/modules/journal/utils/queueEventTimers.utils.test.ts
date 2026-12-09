import { expect, test } from "bun:test";

import type { QueueEvent } from "@/modules/journal/entities/queueEvent.entity.ts";
import { journalTimingsFrom } from "@/modules/journal/utils/chainSchedule.utils.ts";
import { configFrom } from "@/testing/fixtures/journal.fixture.ts";

import {
  answerTarget,
  eventTimers,
  nextPingAt,
  nextPingTimer,
  staleAfterMs,
} from "./queueEventTimers.utils.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const timings = journalTimingsFrom(configFrom({}));

const EVENT: QueueEvent = {
  id: "ev1",
  kind: "question",
  priority: 1,
  title: "t",
  line: "l",
  blocks: [],
  orchestratorId: "o1",
  agentId: "a1",
  terminalId: null,
  createdBy: "agent",
  dedupeKey: null,
  permission: null,
  plan: null,
  state: "open",
  version: 4,
  snoozedUntil: null,
  staleAt: null,
  staleRemoveAt: null,
  answer: null,
  resolution: null,
  asks: [],
  pings: 0,
  lastPingAt: null,
  touchedAt: 1000,
  createdAt: 1000,
  updatedAt: 1000,
};

test("config sets the stale age, so a general event goes stale sooner", () => {
  expect(staleAfterMs({ ...EVENT, kind: "general" }, timings)).toBe(24 * HOUR);
  expect(staleAfterMs(EVENT, timings)).toBe(72 * HOUR);
});

test("the next ping follows the priority's interval, the ping count and the last ping", () => {
  expect(nextPingAt(EVENT, 1000, timings)).toBe(1000 + 15 * MINUTE);
  expect(nextPingAt({ ...EVENT, priority: 2 }, 1000, timings)).toBe(1000 + 120 * MINUTE);
  expect(nextPingAt({ ...EVENT, priority: 3 }, 1000, timings)).toBeNull();
  expect(nextPingAt({ ...EVENT, pings: 2 }, 1000, timings)).toBeNull();
  expect(nextPingAt(EVENT, 5 * HOUR, timings)).toBe(5 * HOUR);
  expect(
    nextPingAt({ ...EVENT, pings: 1, lastPingAt: 5 * HOUR }, 5 * HOUR, timings),
  ).toBe(5 * HOUR + 15 * MINUTE);
});

test("a ping timer is keyed to the event's version", () => {
  expect(nextPingTimer(EVENT, 1000, timings)).toEqual([
    {
      kind: "timer",
      timerKind: "event.ping",
      dueAt: 1000 + 15 * MINUTE,
      entity: "event:ev1",
      entityVersion: 4,
      event: { type: "EventPingDue", eventId: "ev1" },
    },
  ]);
  expect(nextPingTimer({ ...EVENT, priority: 3 }, 1000, timings)).toEqual([]);
});

function kinds(event: QueueEvent): readonly string[] {
  return eventTimers(event, 2000, timings).map((timer) => timer.timerKind);
}

test("each state holds the timers that guard it", () => {
  expect(kinds(EVENT)).toEqual(["event.stale", "event.ping"]);
  expect(kinds({ ...EVENT, state: "snoozed", snoozedUntil: 9000 })).toEqual([
    "event.snooze",
  ]);
  expect(kinds({ ...EVENT, state: "stale", staleRemoveAt: 9000 })).toEqual([
    "event.remove",
  ]);
  expect(kinds({ ...EVENT, state: "answered" })).toEqual([]);
  expect(kinds({ ...EVENT, state: "resolved" })).toEqual([]);
  expect(kinds({ ...EVENT, state: "expired" })).toEqual([]);
});

test("an answer goes to the agent, or to the orchestrator when no agent raised the event", () => {
  expect(answerTarget(EVENT)).toBe("agent:a1");
  expect(answerTarget({ ...EVENT, agentId: null })).toBe("orch:o1");
});
