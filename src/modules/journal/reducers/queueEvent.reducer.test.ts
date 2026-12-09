import { describe, expect, test } from "bun:test";

import type { QueueEvent } from "@/modules/journal/entities/queueEvent.entity.ts";
import {
  type DomainEvent,
  TelegramPayloadSchema,
} from "@/modules/journal/schemas/domainEvent.schema.ts";
import type {
  DomainState,
  OutboxEffect,
  ReduceResult,
  TimerEffect,
} from "@/modules/journal/types/journal.typedefs.ts";
import { journalTimingsFrom } from "@/modules/journal/utils/chainSchedule.utils.ts";
import { emptyState } from "@/modules/journal/utils/domainState.utils.ts";
import { configFrom } from "@/testing/fixtures/journal.fixture.ts";

import { type QueueDomainEvent, reduceQueueEvent } from "./queueEvent.reducer.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const T = 1_000_000_000;
const timings = journalTimingsFrom(configFrom({}));

type Created = Extract<DomainEvent, { type: "EventCreated" }>;

function created(overrides: Partial<Created> = {}): Created {
  return {
    type: "EventCreated",
    eventId: "ev1",
    kind: "question",
    priority: 1,
    title: "Which database?",
    line: "needs a choice",
    blocks: [{ type: "text", text: "pick one" }],
    orchestratorId: "o1",
    agentId: "a1",
    terminalId: "t1",
    createdBy: "agent",
    dedupeKey: null,
    permission: null,
    ...overrides,
  };
}

type Step = readonly [event: QueueDomainEvent, at: number];

type Run = {
  readonly state: DomainState;
  readonly last: ReduceResult;
  readonly event: QueueEvent;
};

/** Applies the events in order at their own times and keeps the last result. */
function run(steps: readonly Step[]): Run {
  let state = emptyState();
  let last: ReduceResult = { state, effects: [] };
  for (const [event, at] of steps) {
    last = reduceQueueEvent(state, event, at, timings);
    state = last.state;
  }
  const event = state.events.get("ev1");
  if (event === undefined) throw new Error("no event ev1");
  return { state, last, event };
}

function timers(result: ReduceResult): readonly TimerEffect[] {
  return result.effects.filter(
    (effect): effect is TimerEffect => effect.kind === "timer",
  );
}

function rows(result: ReduceResult): readonly OutboxEffect[] {
  return result.effects.filter(
    (effect): effect is OutboxEffect => effect.kind === "outbox",
  );
}

function due(result: ReduceResult): Record<string, number> {
  return Object.fromEntries(
    timers(result).map((timer) => [timer.timerKind, timer.dueAt - T]),
  );
}

const ANSWER = { action: "answer", option: "A", text: null, by: "person" } as const;
const answered = (at: number): Step => [
  { type: "EventAnswered", eventId: "ev1", answer: ANSWER },
  at,
];

describe("raising", () => {
  test("an open event starts at version 1 with a stale timer and, for P1, a ping timer", () => {
    const { event, last } = run([[created(), T]]);

    expect(event).toMatchObject({ state: "open", version: 1, pings: 0, touchedAt: T });
    expect(due(last)).toEqual({ "event.stale": 72 * HOUR, "event.ping": 15 * MINUTE });
    expect(timers(last).every((timer) => timer.entity === "event:ev1")).toBe(true);
    expect(timers(last).every((timer) => timer.entityVersion === 1)).toBe(true);
  });

  test.each([
    [1, { "event.stale": 72 * HOUR, "event.ping": 15 * MINUTE }],
    [2, { "event.stale": 72 * HOUR, "event.ping": 2 * HOUR }],
    [3, { "event.stale": 72 * HOUR }],
  ] as const)("a P%i event schedules %j", (priority, expected) => {
    expect(due(run([[created({ priority }), T]]).last)).toEqual({ ...expected });
  });

  test("a general event goes stale after 24 hours, the others after 72", () => {
    expect(due(run([[created({ kind: "general", priority: 3 }), T]]).last)).toEqual({
      "event.stale": 24 * HOUR,
    });
  });

  test("an fyi event is born resolved and holds no timer", () => {
    const { event, last } = run([[created({ kind: "fyi", priority: 3 }), T]]);

    expect(event.state).toBe("resolved");
    expect(event.resolution).toEqual({ by: "agent", reason: "fyi", at: T });
    expect(timers(last)).toEqual([]);
  });

  test("raising the same id twice changes nothing", () => {
    const first = run([[created(), T]]);

    const again = reduceQueueEvent(
      first.state,
      created({ title: "other" }),
      T + 1,
      timings,
    );

    expect(again.state).toBe(first.state);
    expect(again.effects).toEqual([]);
  });
});

describe("update", () => {
  test("an update changes only what it names, resets the age and re-arms the timers", () => {
    const { event, last } = run([
      [created(), T],
      [
        {
          type: "EventUpdated",
          eventId: "ev1",
          title: "New",
          line: null,
          priority: 2,
          blocks: null,
        },
        T + 10 * HOUR,
      ],
    ]);

    expect(event).toMatchObject({
      title: "New",
      line: "needs a choice",
      priority: 2,
      version: 2,
      touchedAt: T + 10 * HOUR,
      createdAt: T,
    });
    expect(due(last)).toEqual({ "event.stale": 82 * HOUR, "event.ping": 10 * HOUR });
    expect(timers(last).every((timer) => timer.entityVersion === 2)).toBe(true);
  });

  test("an update of a stale event reopens it", () => {
    const { event } = run([
      [created(), T],
      [{ type: "EventStaleDue", eventId: "ev1" }, T + 72 * HOUR],
      [
        {
          type: "EventUpdated",
          eventId: "ev1",
          title: null,
          line: "still needed",
          priority: null,
          blocks: null,
        },
        T + 73 * HOUR,
      ],
    ]);

    expect(event).toMatchObject({ state: "open", staleAt: null, staleRemoveAt: null });
  });

  test("an update after the answer is ignored", () => {
    const first = run([[created(), T], answered(T + 1)]);

    const again = reduceQueueEvent(
      first.state,
      {
        type: "EventUpdated",
        eventId: "ev1",
        title: "late",
        line: null,
        priority: null,
        blocks: null,
      },
      T + 2,
      timings,
    );

    expect(again.state).toBe(first.state);
  });
});

describe("answer and delivery", () => {
  test("an answer makes the event answered and queues one answer row for the agent", () => {
    const { event, last } = run([[created(), T], answered(T + MINUTE)]);

    expect(event).toMatchObject({ state: "answered", version: 2 });
    expect(event.answer).toEqual({
      ...ANSWER,
      at: T + MINUTE,
      deliveredAt: null,
      via: null,
    });
    expect(timers(last)).toEqual([]);
    expect(rows(last)).toEqual([
      {
        kind: "outbox",
        channel: "deliver_message",
        target: "agent:a1",
        payload: { kind: "event", eventId: "ev1", askId: null },
        nextAt: T + MINUTE,
      },
    ]);
  });

  test("an event with no agent is answered to its orchestrator", () => {
    const { last } = run([[created({ agentId: null }), T], answered(T + 1)]);

    expect(rows(last).map((row) => row.target)).toEqual(["orch:o1"]);
  });

  test("a permission answer queues no row: the waiting hook returns it", () => {
    const { event, last } = run([
      [created({ kind: "permission", priority: 2 }), T],
      answered(T + 1),
    ]);

    expect(event.state).toBe("answered");
    expect(rows(last)).toEqual([]);
  });

  test("a general event resolves on its answer, with nothing to deliver", () => {
    const { event, last } = run([
      [created({ kind: "general", priority: 3 }), T],
      answered(T + 1),
    ]);

    expect(event.state).toBe("resolved");
    expect(event.resolution).toEqual({ by: "person", reason: "got it", at: T + 1 });
    expect(rows(last)).toEqual([]);
  });

  test("a second answer changes nothing", () => {
    const first = run([[created(), T], answered(T + 1)]);

    const again = reduceQueueEvent(
      first.state,
      { type: "EventAnswered", eventId: "ev1", answer: { ...ANSWER, option: "B" } },
      T + 2,
      timings,
    );

    expect(again.state).toBe(first.state);
  });

  test.each(["wait", "typed", "stop", "hook"] as const)(
    "delivery by %s resolves the event and records how",
    (via) => {
      const { event } = run([
        [created(), T],
        answered(T + 1),
        [{ type: "AnswerDelivered", eventId: "ev1", via }, T + 2],
      ]);

      expect(event.state).toBe("resolved");
      expect(event.answer).toMatchObject({ deliveredAt: T + 2, via });
      expect(event.resolution?.by).toBe(via === "hook" ? "hook" : "agent");
    },
  );

  describe("an answer taken back as work before it was delivered", () => {
    const keep: Step = [KEPT_OPEN, T + 2];
    const deliver: Step = [
      { type: "AnswerDelivered", eventId: "ev1", via: "wait" },
      T + 3,
    ];

    test("it hands the event back on delivery instead of resolving it", () => {
      const { event, last } = run([[created(), T], answered(T + 1), keep, deliver]);

      expect(event).toMatchObject({ state: "handed_back" });
      expect(event.answer).toMatchObject({ keepOpen: true, deliveredAt: T + 3 });
      expect(rows(last)).toEqual([]);
    });

    test("until delivery the event stays answered, with the same words and no second row", () => {
      const { event, last } = run([[created(), T], answered(T + 1), keep]);

      expect(event).toMatchObject({ state: "answered" });
      expect(event.answer).toMatchObject({
        ...ANSWER,
        keepOpen: true,
        deliveredAt: null,
      });
      expect(rows(last)).toEqual([]);
    });

    test("after delivery, before an answer, or twice, it changes nothing", () => {
      const resolved = run([[created(), T], answered(T + 1), deliver]);
      const open = run([[created(), T]]);
      const twice = run([[created(), T], answered(T + 1), keep]);

      for (const settled of [resolved, open, twice]) {
        const again = reduceQueueEvent(settled.state, KEPT_OPEN, T + 9, timings);
        expect(again.state).toBe(settled.state);
      }
    });
  });

  test("a delivery with no answer waiting changes nothing", () => {
    const first = run([[created(), T]]);

    const again = reduceQueueEvent(
      first.state,
      { type: "AnswerDelivered", eventId: "ev1", via: "wait" },
      T + 1,
      timings,
    );

    expect(again.state).toBe(first.state);
  });
});

const KEPT_OPEN: QueueDomainEvent = { type: "AnswerKeptOpen", eventId: "ev1" };
const SNOOZE: Step = [{ type: "EventSnoozed", eventId: "ev1", until: T + HOUR }, T + 1];
const GO_STALE: Step = [{ type: "EventStaleDue", eventId: "ev1" }, T + 72 * HOUR];

function reachState(state: QueueEvent["state"]): readonly Step[] {
  switch (state) {
    case "snoozed":
      return [[created(), T], SNOOZE];
    case "stale":
      return [[created(), T], GO_STALE];
    case "answered":
      return [[created(), T], answered(T + 1)];
    default:
      return [[created(), T]];
  }
}

describe("resolve and expire", () => {
  test.each(["open", "snoozed", "stale", "answered"] as const)(
    "a %s event can be resolved by the agent",
    (state) => {
      const { event } = run([
        ...reachState(state),
        [
          {
            type: "EventResolved",
            eventId: "ev1",
            by: "agent",
            reason: "done in the terminal",
          },
          T + 80 * HOUR,
        ],
      ]);

      expect(event.state).toBe("resolved");
      expect(event.resolution).toEqual({
        by: "agent",
        reason: "done in the terminal",
        at: T + 80 * HOUR,
      });
    },
  );

  test("expiring records who and why, and holds no timer", () => {
    const { event, last } = run([
      [created({ kind: "permission", priority: 2 }), T],
      [
        {
          type: "EventExpired",
          eventId: "ev1",
          by: "hook",
          reason: "the prompt timed out",
        },
        T + 1,
      ],
    ]);

    expect(event.state).toBe("expired");
    expect(event.resolution).toEqual({
      by: "hook",
      reason: "the prompt timed out",
      at: T + 1,
    });
    expect(timers(last)).toEqual([]);
  });

  test("a finished event ignores a resolve and an expire", () => {
    const first = run([
      [created(), T],
      [{ type: "EventResolved", eventId: "ev1", by: "agent", reason: "x" }, T + 1],
    ]);
    const resolved = reduceQueueEvent(
      first.state,
      { type: "EventResolved", eventId: "ev1", by: "person", reason: "y" },
      T + 2,
      timings,
    );
    const expired = reduceQueueEvent(
      first.state,
      { type: "EventExpired", eventId: "ev1", by: "timer", reason: "z" },
      T + 2,
      timings,
    );

    expect(resolved.state).toBe(first.state);
    expect(expired.state).toBe(first.state);
  });

  test("an event nobody raised is ignored", () => {
    const result = reduceQueueEvent(
      emptyState(),
      { type: "EventResolved", eventId: "nope", by: "agent", reason: "x" },
      T,
      timings,
    );

    expect(result.effects).toEqual([]);
    expect(result.state.events.size).toBe(0);
  });
});

describe("snooze", () => {
  test("a snoozed event waits for its time, then returns to open and pings at once, once per interval", () => {
    const snoozed = run([
      [created(), T],
      [{ type: "EventSnoozed", eventId: "ev1", until: T + 2 * HOUR }, T + MINUTE],
    ]);

    expect(snoozed.event).toMatchObject({
      state: "snoozed",
      snoozedUntil: T + 2 * HOUR,
      version: 2,
    });
    expect(due(snoozed.last)).toEqual({ "event.snooze": 2 * HOUR });

    const woke = run([
      [created(), T],
      [{ type: "EventSnoozed", eventId: "ev1", until: T + 2 * HOUR }, T + MINUTE],
      [{ type: "EventSnoozeDue", eventId: "ev1" }, T + 2 * HOUR],
    ]);
    expect(woke.event).toMatchObject({
      state: "open",
      snoozedUntil: null,
      touchedAt: T + 2 * HOUR,
    });
    expect(due(woke.last)).toEqual({ "event.stale": 74 * HOUR, "event.ping": 2 * HOUR });

    const pinged = reduceQueueEvent(
      woke.state,
      { type: "EventPingDue", eventId: "ev1" },
      T + 2 * HOUR,
      timings,
    );
    expect(due(pinged)).toEqual({ "event.ping": 2 * HOUR + 15 * MINUTE });
  });

  test("a snooze due for an event that is not snoozed changes nothing", () => {
    const first = run([[created(), T]]);

    const again = reduceQueueEvent(
      first.state,
      { type: "EventSnoozeDue", eventId: "ev1" },
      T + 1,
      timings,
    );

    expect(again.state).toBe(first.state);
  });

  test("a final event cannot be snoozed", () => {
    const first = run([
      [created(), T],
      [{ type: "EventResolved", eventId: "ev1", by: "agent", reason: "x" }, T + 1],
    ]);

    const again = reduceQueueEvent(
      first.state,
      { type: "EventSnoozed", eventId: "ev1", until: T + HOUR },
      T + 2,
      timings,
    );

    expect(again.state).toBe(first.state);
  });
});

describe("stale and keep", () => {
  const STALE_AT = T + 72 * HOUR;

  test("an unanswered event goes stale and is removed four hours later", () => {
    const stale = run([
      [created(), T],
      [{ type: "EventStaleDue", eventId: "ev1" }, STALE_AT],
    ]);

    expect(stale.event).toMatchObject({
      state: "stale",
      staleAt: STALE_AT,
      staleRemoveAt: STALE_AT + 4 * HOUR,
    });
    expect(due(stale.last)).toEqual({ "event.remove": 76 * HOUR });

    const removed = run([
      [created(), T],
      [{ type: "EventStaleDue", eventId: "ev1" }, STALE_AT],
      [{ type: "EventRemoveDue", eventId: "ev1" }, STALE_AT + 4 * HOUR],
    ]);
    expect(removed.event.state).toBe("expired");
    expect(removed.event.resolution).toEqual({
      by: "timer",
      reason: "stale and not kept",
      at: STALE_AT + 4 * HOUR,
    });
    expect(rows(removed.last)).toEqual([
      {
        kind: "outbox",
        channel: "deliver_message",
        target: "agent:a1",
        payload: { kind: "event", eventId: "ev1", askId: null },
        nextAt: STALE_AT + 4 * HOUR,
      },
    ]);
  });

  test("a note that goes unread is removed without telling anyone", () => {
    const removed = run([
      [created({ kind: "general", priority: 3 }), T],
      [{ type: "EventStaleDue", eventId: "ev1" }, T + 24 * HOUR],
      [{ type: "EventRemoveDue", eventId: "ev1" }, T + 28 * HOUR],
    ]);

    expect(removed.event.state).toBe("expired");
    expect(rows(removed.last)).toEqual([]);
  });

  test("Keep reopens it, resets the age and cancels the removal by version", () => {
    const kept = run([
      [created(), T],
      [{ type: "EventStaleDue", eventId: "ev1" }, STALE_AT],
      [{ type: "EventKept", eventId: "ev1" }, STALE_AT + HOUR],
    ]);

    expect(kept.event).toMatchObject({
      state: "open",
      staleAt: null,
      staleRemoveAt: null,
      touchedAt: STALE_AT + HOUR,
      version: 3,
    });
    expect(due(kept.last)["event.stale"]).toBe(72 * HOUR + 72 * HOUR + HOUR);

    const lateRemoval = reduceQueueEvent(
      kept.state,
      { type: "EventRemoveDue", eventId: "ev1" },
      STALE_AT + 4 * HOUR,
      timings,
    );
    expect(lateRemoval.state).toBe(kept.state);
  });

  test("Keep on an event that is not stale changes nothing", () => {
    const first = run([[created(), T]]);

    const again = reduceQueueEvent(
      first.state,
      { type: "EventKept", eventId: "ev1" },
      T + 1,
      timings,
    );

    expect(again.state).toBe(first.state);
  });

  test("a stale timer that fires after the answer changes nothing", () => {
    const first = run([[created(), T], answered(T + 1)]);

    const again = reduceQueueEvent(
      first.state,
      { type: "EventStaleDue", eventId: "ev1" },
      STALE_AT,
      timings,
    );

    expect(again.state).toBe(first.state);
  });
});

describe("ping", () => {
  const ping: QueueDomainEvent = { type: "EventPingDue", eventId: "ev1" };

  test("a due ping sends one Telegram row and schedules the next at the next interval", () => {
    const { event, last } = run([
      [created(), T],
      [ping, T + 15 * MINUTE],
    ]);

    expect(event).toMatchObject({ pings: 1, lastPingAt: T + 15 * MINUTE, version: 1 });
    expect(rows(last)).toEqual([
      {
        kind: "outbox",
        channel: "telegram",
        target: "default",
        payload: {
          kind: "event_ping",
          eventId: "ev1",
          eventKind: "question",
          priority: 1,
          title: "Which database?",
          line: "needs a choice",
          orchestratorId: "o1",
          agentId: "a1",
          pingNo: 1,
          createdAt: T,
        },
        nextAt: T + 15 * MINUTE,
      },
    ]);
    expect(due(last)).toEqual({ "event.ping": 30 * MINUTE });
    expect(timers(last)[0]?.entityVersion).toBe(1);
  });

  test("at most two pings are sent", () => {
    const { event, last } = run([
      [created(), T],
      [ping, T + 15 * MINUTE],
      [ping, T + 30 * MINUTE],
    ]);

    expect(event.pings).toBe(2);
    expect(timers(last)).toEqual([]);

    const third = reduceQueueEvent(last.state, ping, T + 45 * MINUTE, timings);
    expect(third.state).toBe(last.state);
    expect(third.effects).toEqual([]);
  });

  test("a ping for an event that is no longer open sends nothing", () => {
    const first = run([[created(), T], answered(T + 1)]);

    const again = reduceQueueEvent(first.state, ping, T + 15 * MINUTE, timings);

    expect(again.effects).toEqual([]);
  });

  test("an update after a ping keeps the ping count, so the cap holds", () => {
    const { event } = run([
      [created(), T],
      [ping, T + 15 * MINUTE],
      [
        {
          type: "EventUpdated",
          eventId: "ev1",
          title: "x",
          line: null,
          priority: null,
          blocks: null,
        },
        T + 16 * MINUTE,
      ],
    ]);

    expect(event.pings).toBe(1);
  });
});

describe("ask thread", () => {
  const toAgent: QueueDomainEvent = {
    type: "EventAsked",
    eventId: "ev1",
    message: { id: "m1", from: "person", to: "agent", text: "why not B?" },
  };

  test("a question to the agent is stored and queued for delivery, without moving the event", () => {
    const { event, last } = run([
      [created(), T],
      [toAgent, T + MINUTE],
    ]);

    expect(event.asks).toEqual([
      {
        id: "m1",
        from: "person",
        to: "agent",
        text: "why not B?",
        at: T + MINUTE,
        deliveredAt: null,
      },
    ]);
    expect(event).toMatchObject({ state: "open", version: 1 });
    expect(rows(last)).toEqual([
      {
        kind: "outbox",
        channel: "deliver_message",
        target: "agent:a1",
        payload: { kind: "event", eventId: "ev1", askId: "m1" },
        nextAt: T + MINUTE,
      },
    ]);
    expect(timers(last)).toEqual([]);
  });

  test("a reply to the user needs no delivery and is read at once", () => {
    const { event, last } = run([
      [created(), T],
      [toAgent, T + MINUTE],
      [
        {
          type: "EventAsked",
          eventId: "ev1",
          message: { id: "m2", from: "agent", to: "person", text: "B breaks CI" },
        },
        T + 2 * MINUTE,
      ],
    ]);

    expect(event.asks[1]).toMatchObject({ id: "m2", deliveredAt: T + 2 * MINUTE });
    expect(rows(last)).toEqual([
      {
        kind: "outbox",
        channel: "telegram",
        target: "default",
        payload: { kind: "ask_reply", eventId: "ev1", askId: "m2" },
        nextAt: T + 2 * MINUTE,
      },
    ]);
    expect(TelegramPayloadSchema.safeParse(rows(last)[0]?.payload).success).toBe(true);
  });

  test("delivery marks the message once", () => {
    const delivered: QueueDomainEvent = {
      type: "AskDelivered",
      eventId: "ev1",
      askId: "m1",
    };
    const first = run([
      [created(), T],
      [toAgent, T + MINUTE],
      [delivered, T + 2 * MINUTE],
    ]);

    const again = reduceQueueEvent(first.state, delivered, T + 3 * MINUTE, timings);

    expect(first.event.asks[0]?.deliveredAt).toBe(T + 2 * MINUTE);
    expect(again.state).toBe(first.state);
  });

  test("a message with a known id, or on a finished event, is ignored", () => {
    const first = run([
      [created(), T],
      [toAgent, T + MINUTE],
    ]);
    const twice = reduceQueueEvent(first.state, toAgent, T + 2 * MINUTE, timings);
    const done = run([
      [created(), T],
      [{ type: "EventResolved", eventId: "ev1", by: "agent", reason: "x" }, T + 1],
    ]);
    const late = reduceQueueEvent(done.state, toAgent, T + 2, timings);

    expect(twice.state).toBe(first.state);
    expect(late.state).toBe(done.state);
  });
});

const DAY = 24 * HOUR;

function many(count: number, priority: 1 | 3 = 3, prefix = "ev"): readonly Step[] {
  return Array.from({ length: count }, (_, index): Step => [
    created({ eventId: `${prefix}${index + 1}`, priority, title: `item ${index + 1}` }),
    T + index,
  ]);
}

function digestOf(steps: readonly Step[]): ReduceResult {
  const state = steps.reduce(
    (current, [event, at]) => reduceQueueEvent(current, event, at, timings).state,
    emptyState(),
  );
  return reduceQueueEvent(
    state,
    { type: "EventDigestDue", day: "2026-12-08" },
    T + DAY,
    timings,
  );
}

function digestItems(result: ReduceResult): readonly string[] {
  const parsed = TelegramPayloadSchema.parse(rows(result)[0]?.payload);
  return parsed.kind === "digest" ? parsed.items.map((item) => item.eventId) : [];
}

describe("daily digest", () => {
  test("lists the open P3 events, oldest first, in one Telegram row", () => {
    const result = digestOf([...many(2), ...many(1, 1, "urgent")]);

    expect(rows(result)).toHaveLength(1);
    expect(rows(result)[0]?.payload).toMatchObject({
      kind: "digest",
      day: "2026-12-08",
      total: 2,
    });
    expect(digestItems(result)).toEqual(["ev1", "ev2"]);
  });

  test("is cut at fifteen items and still reports the total", () => {
    const result = digestOf(many(17));

    expect(rows(result)[0]?.payload).toMatchObject({ total: 17 });
    expect(digestItems(result)).toHaveLength(15);
  });

  test("sends nothing when no P3 event is open", () => {
    expect(digestOf(many(2, 1)).effects).toEqual([]);
    expect(digestOf([]).effects).toEqual([]);
  });
});

function ref(version: number, status: "pending" | "changes_requested" | "approved") {
  return {
    reviewId: `r${version}`,
    planId: "p-1",
    projectKey: "repo.p-1",
    version,
    url: `http://x/?review=r${version}`,
    status,
  };
}

function plan(overrides: Partial<Created> = {}): Created {
  return created({
    kind: "plan_review",
    priority: 2,
    plan: ref(1, "pending"),
    ...overrides,
  });
}

describe("a plan_review event follows one plan", () => {
  test("the plan is stored on the event, and an update replaces it", () => {
    const { event } = run([
      [plan(), T],
      [
        {
          type: "EventUpdated",
          eventId: "ev1",
          title: "v2",
          line: null,
          priority: null,
          blocks: null,
          plan: ref(2, "pending"),
        },
        T + MINUTE,
      ],
    ]);

    expect(event).toMatchObject({ title: "v2", plan: { version: 2, reviewId: "r2" } });
  });

  test("a resolve with a plan stores its new status", () => {
    const { event } = run([
      [plan(), T],
      [
        {
          type: "EventResolved",
          eventId: "ev1",
          by: "plan_review",
          reason: "changes requested in plan review",
          plan: ref(1, "changes_requested"),
        },
        T + MINUTE,
      ],
    ]);

    expect(event).toMatchObject({
      state: "resolved",
      plan: { status: "changes_requested" },
    });
  });

  test("a plan sent back for changes reopens as the same event, with timers for the new version", () => {
    const sentBack: Step = [
      {
        type: "EventResolved",
        eventId: "ev1",
        by: "plan_review",
        reason: "changes",
        plan: ref(1, "changes_requested"),
      },
      T + MINUTE,
    ];
    const result = run([
      [plan(), T],
      sentBack,
      [
        {
          type: "EventReopened",
          eventId: "ev1",
          title: "v2 title",
          line: "plan v2",
          blocks: [{ type: "text", text: "v2" }],
          plan: ref(2, "pending"),
        },
        T + 2 * MINUTE,
      ],
    ]);

    expect(result.event).toMatchObject({
      state: "open",
      title: "v2 title",
      resolution: null,
      plan: { version: 2, status: "pending" },
      createdAt: T,
      updatedAt: T + 2 * MINUTE,
    });
    expect(timers(result.last).map((timer) => timer.timerKind)).toContain("event.stale");
    expect(
      timers(result.last).every((timer) => timer.entityVersion === result.event.version),
    ).toBe(true);
  });

  test("an approved plan, or a question, is not reopened", () => {
    const reopen: QueueDomainEvent = {
      type: "EventReopened",
      eventId: "ev1",
      title: "again",
      line: "again",
      blocks: [{ type: "text", text: "x" }],
      plan: ref(2, "pending"),
    };
    const approved = run([
      [plan(), T],
      [
        {
          type: "EventResolved",
          eventId: "ev1",
          by: "plan_review",
          reason: "approved",
          plan: ref(1, "approved"),
        },
        T + MINUTE,
      ],
      [reopen, T + 2 * MINUTE],
    ]);
    const question = run([
      [created(), T],
      [
        {
          type: "EventResolved",
          eventId: "ev1",
          by: "agent",
          reason: "done",
          plan: null,
        },
        T + MINUTE,
      ],
      [reopen, T + 2 * MINUTE],
    ]);

    expect(approved.event).toMatchObject({ state: "resolved", title: "Which database?" });
    expect(approved.event.plan?.status).toBe("approved");
    expect(question.event.state).toBe("resolved");
  });

  test("an event logged before plans existed has no plan", () => {
    const old = created();
    const { plan: _plan, ...withoutPlan } = old;

    expect(run([[withoutPlan, T]]).event.plan).toBeNull();
  });
});

const KEEP_OPEN = { ...ANSWER, action: "text", option: null, text: "dig in" } as const;
const keptOpen = (at: number): Step => [
  {
    type: "EventAnswered",
    eventId: "ev1",
    answer: { ...KEEP_OPEN, keepOpen: true },
  },
  at,
];
const deliveredAt = (at: number): Step => [
  { type: "AnswerDelivered", eventId: "ev1", via: "typed" },
  at,
];
const handBack = (at: number): Step => [
  { type: "EventHandedBack", eventId: "ev1", by: "person" },
  at,
];

describe("handed back", () => {
  test("an answer that keeps the event open is delivered like any other, then hands it back", () => {
    const answering = run([[created(), T], keptOpen(T + MINUTE)]);
    expect(answering.event.state).toBe("answered");
    expect(rows(answering.last).map((row) => row.channel)).toEqual(["deliver_message"]);

    const { event, last } = run([
      [created(), T],
      keptOpen(T + MINUTE),
      deliveredAt(T + 2 * MINUTE),
    ]);

    expect(event).toMatchObject({
      state: "handed_back",
      resolution: null,
      touchedAt: T + 2 * MINUTE,
      answer: {
        text: "dig in",
        keepOpen: true,
        deliveredAt: T + 2 * MINUTE,
        via: "typed",
      },
    });
    expect(due(last)).toEqual({
      "event.stale": 2 * MINUTE + 72 * HOUR,
      "event.handback": 2 * MINUTE + 24 * HOUR,
    });
  });

  test("a general note answered with keep open is delivered instead of closed at once", () => {
    const { event, last } = run([
      [created({ kind: "general", priority: 3 }), T],
      keptOpen(T + MINUTE),
    ]);

    expect(event.state).toBe("answered");
    expect(rows(last)).toHaveLength(1);
  });

  test("an Ask that hands back takes an open, snoozed or stale event out of the queue", () => {
    const befores: readonly (readonly Step[])[] = [
      [],
      [[{ type: "EventSnoozed", eventId: "ev1", until: T + HOUR }, T + 1]],
      [[{ type: "EventStaleDue", eventId: "ev1" }, T + 1]],
    ];
    for (const before of befores) {
      const { event, last } = run([[created(), T], ...before, handBack(T + MINUTE)]);

      expect(event).toMatchObject({
        state: "handed_back",
        snoozedUntil: null,
        staleRemoveAt: null,
      });
      expect(due(last)).toEqual({
        "event.stale": MINUTE + 72 * HOUR,
        "event.handback": MINUTE + 24 * HOUR,
      });
    }
  });

  test("a hand back on an answered or final event changes nothing", () => {
    const ends: readonly Step[] = [
      answered(T + 1),
      [{ type: "EventResolved", eventId: "ev1", by: "person", reason: "done" }, T + 1],
    ];
    for (const end of ends) {
      const before = run([[created(), T], end]);
      const after = reduceQueueEvent(
        before.state,
        { type: "EventHandedBack", eventId: "ev1", by: "agent" },
        T + MINUTE,
        timings,
      );
      expect(after.state).toBe(before.state);
    }
  });

  test("no ping goes out while it is handed back", () => {
    const { state, event } = run([[created(), T], handBack(T + MINUTE)]);

    const ping = reduceQueueEvent(
      state,
      { type: "EventPingDue", eventId: "ev1" },
      T + 15 * MINUTE,
      timings,
    );

    expect(ping.state.events.get("ev1")).toBe(event);
    expect(ping.effects).toEqual([]);
  });

  test("a re-ask returns it to open, starts its pings over and pings at once when one is due", () => {
    const { event, last } = run([
      [created(), T],
      [{ type: "EventPingDue", eventId: "ev1" }, T + 15 * MINUTE],
      handBack(T + 20 * MINUTE),
      [
        {
          type: "EventUpdated",
          eventId: "ev1",
          title: "One line for both markets?",
          line: null,
          priority: null,
          blocks: null,
        },
        T + 3 * HOUR,
      ],
    ]);

    expect(event).toMatchObject({
      state: "open",
      title: "One line for both markets?",
      pings: 0,
      lastPingAt: null,
      touchedAt: T + 3 * HOUR,
    });
    expect(due(last)).toEqual({ "event.stale": 75 * HOUR, "event.ping": 3 * HOUR });
  });

  test("it still goes stale, and Keep then puts it back in front of the user", () => {
    const stale = run([
      [created(), T],
      handBack(T + MINUTE),
      [{ type: "EventStaleDue", eventId: "ev1" }, T + MINUTE + 72 * HOUR],
    ]);
    expect(stale.event.state).toBe("stale");

    const kept = reduceQueueEvent(
      stale.state,
      { type: "EventKept", eventId: "ev1" },
      T + 73 * HOUR,
      timings,
    );
    expect(kept.state.events.get("ev1")?.state).toBe("open");
  });

  test("The user may still answer or resolve a handed-back event", () => {
    const answeredAfter = run([[created(), T], handBack(T + MINUTE), answered(T + HOUR)]);
    expect(answeredAfter.event.state).toBe("answered");

    const resolved = run([
      [created(), T],
      handBack(T + MINUTE),
      [{ type: "EventResolved", eventId: "ev1", by: "agent", reason: "done" }, T + HOUR],
    ]);
    expect(resolved.event.state).toBe("resolved");
  });
});
