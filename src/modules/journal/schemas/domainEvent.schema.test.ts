import { describe, expect, test } from "bun:test";

import {
  AnswerColumnSchema,
  AsksColumnSchema,
  BlocksColumnSchema,
  DomainEventSchema,
  ResolutionColumnSchema,
  TelegramPayloadSchema,
  WakeBatchPayloadSchema,
} from "./domainEvent.schema.ts";

test("an event is strict: an unknown type or an extra field is refused", () => {
  expect(
    DomainEventSchema.safeParse({ type: "TerminalBusy", terminalId: "t1" }).success,
  ).toBe(true);
  expect(DomainEventSchema.safeParse({ type: "Nope" }).success).toBe(false);
  expect(
    DomainEventSchema.safeParse({ type: "TerminalBusy", terminalId: "t1", extra: 1 })
      .success,
  ).toBe(false);
  expect(DomainEventSchema.safeParse({ type: "WakesAcked", wakeIds: [] }).success).toBe(
    false,
  );
});

test("outbox payloads carry ids only", () => {
  expect(
    WakeBatchPayloadSchema.safeParse({ orchestratorId: "o1", wakeIds: ["wk-1"] }).success,
  ).toBe(true);
  expect(
    TelegramPayloadSchema.safeParse({
      kind: "not_answering",
      orchestratorId: "o1",
      name: "billing",
      wakeCount: 0,
      oldestAt: 1,
    }).success,
  ).toBe(false);
});

test("an AgentAdopted logged before sessions could start at rest reads as starting in working", () => {
  const logged = {
    type: "AgentAdopted" as const,
    agentId: "a1",
    orchestratorId: "o1",
    name: "lane",
    terminalId: "t1",
  };

  expect(DomainEventSchema.parse(logged)).toEqual({ ...logged, startsAs: "working" });
  expect(DomainEventSchema.safeParse({ ...logged, startsAs: "lost" }).success).toBe(
    false,
  );
});

test("a queue event carries its kind, a priority of 1 to 3 and its blocks as JSON", () => {
  const created = {
    type: "EventCreated",
    eventId: "ev1",
    kind: "question",
    priority: 1,
    title: "t",
    line: "l",
    blocks: [{ type: "text", text: "x" }],
    orchestratorId: "o1",
    agentId: null,
    terminalId: null,
    createdBy: "agent",
    dedupeKey: null,
    permission: null,
  };

  expect(DomainEventSchema.safeParse(created).success).toBe(true);
  expect(DomainEventSchema.safeParse({ ...created, priority: 4 }).success).toBe(false);
  expect(DomainEventSchema.safeParse({ ...created, kind: "agent_problem" }).success).toBe(
    false,
  );
});

test("the queue's Telegram payloads name the event, never its blocks", () => {
  const ping = {
    kind: "event_ping",
    eventId: "ev1",
    eventKind: "go",
    priority: 2,
    title: "t",
    line: "l",
    orchestratorId: "o1",
    agentId: null,
    pingNo: 1,
    createdAt: 1,
  };

  expect(TelegramPayloadSchema.safeParse(ping).success).toBe(true);
  expect(TelegramPayloadSchema.safeParse({ ...ping, pingNo: 0 }).success).toBe(false);
  expect(
    TelegramPayloadSchema.safeParse({ kind: "digest", day: "d", total: 1, items: [] })
      .success,
  ).toBe(true);
});

test("a damaged JSON column decodes to its empty value", () => {
  expect(BlocksColumnSchema.parse("nope")).toEqual([]);
  expect(AnswerColumnSchema.parse({ action: 1 })).toBeNull();
  expect(ResolutionColumnSchema.parse(5)).toBeNull();
  expect(AsksColumnSchema.parse({})).toEqual([]);
});

describe("the person's legacy id", () => {
  const LEGACY = "pavlo";

  test("reads as person in every logged event that names the person", () => {
    const events = [
      { type: "EventHandedBack", eventId: "ev1", by: LEGACY },
      { type: "EventResolved", eventId: "ev1", by: LEGACY, reason: "done" },
      { type: "EventExpired", eventId: "ev1", by: LEGACY, reason: "gone" },
      {
        type: "EventAnswered",
        eventId: "ev1",
        answer: { action: "answer", option: "A", text: null, by: LEGACY },
      },
      {
        type: "EventAsked",
        eventId: "ev1",
        message: { id: "m1", from: LEGACY, to: "agent", text: "why?" },
      },
    ];

    expect(events.map((event) => JSON.stringify(DomainEventSchema.parse(event)))).toEqual(
      events.map((event) => JSON.stringify(event).replaceAll(`"${LEGACY}"`, '"person"')),
    );
  });

  test("reads as person in the queue event columns, which would drop the value otherwise", () => {
    expect(
      AnswerColumnSchema.parse({
        action: "answer",
        option: "A",
        text: null,
        by: LEGACY,
        at: 1,
        deliveredAt: null,
        via: null,
      })?.by,
    ).toBe("person");
    expect(ResolutionColumnSchema.parse({ by: LEGACY, reason: "r", at: 1 })?.by).toBe(
      "person",
    );
    expect(
      AsksColumnSchema.parse([
        { id: "m1", from: "agent", to: LEGACY, text: "x", at: 1, deliveredAt: null },
      ]),
    ).toMatchObject([{ from: "agent", to: "person" }]);
  });

  test("is the only other name accepted for the person", () => {
    expect(
      DomainEventSchema.safeParse({ type: "EventHandedBack", eventId: "ev1", by: "bob" })
        .success,
    ).toBe(false);
  });
});
