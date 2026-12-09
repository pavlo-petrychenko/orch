import { expect, test } from "bun:test";

import { makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";

import { OutboxRepository } from "./outbox.repository.ts";

test("only open rows are due or next; each ending is recorded", () => {
  const { ctx, database } = makeJournalHarness();
  const insert =
    "INSERT INTO outbox (id, channel, target, payload, dedup_key, next_at) VALUES (?, 'wake', 'o1', '{\"n\":1}', ?, ?)";
  for (const [id, at] of [
    ["a", 10],
    ["b", 20],
    ["c", 30],
    ["d", 40],
    ["e", 50],
  ] as const) {
    database.run(insert, [id, id, at]);
  }
  const outbox = new OutboxRepository(ctx);

  outbox.markSent("a", 11);
  outbox.fail("b", 3, 21, "gone");
  outbox.drop("c", 31, "acked");
  outbox.retry("d", 1, 45, "busy");
  outbox.defer("e", 60);

  expect(outbox.due(45)).toEqual([
    {
      id: "d",
      channel: "wake",
      target: "o1",
      payload: { n: 1 },
      attempts: 1,
      nextAt: 45,
    },
  ]);
  expect(outbox.nextDueAt()).toBe(45);
  expect(
    database.query(
      "SELECT last_error FROM outbox WHERE id IN ('b', 'c') ORDER BY id",
      [],
    ),
  ).toEqual([{ last_error: "gone" }, { last_error: "acked" }]);
});

test("pending lists a target's open rows whenever they are due", () => {
  const { ctx, database } = makeJournalHarness();
  const insert =
    "INSERT INTO outbox (id, channel, target, payload, dedup_key, next_at) VALUES (?, ?, ?, '{}', ?, ?)";
  database.run(insert, ["a", "deliver_message", "agent:1", "a", 500]);
  database.run(insert, ["b", "deliver_message", "agent:2", "b", 10]);
  database.run(insert, ["c", "wake", "agent:1", "c", 10]);
  database.run(insert, ["d", "deliver_message", "agent:1", "d", 20]);
  const outbox = new OutboxRepository(ctx);
  outbox.markSent("d", 21);

  expect(outbox.pending("deliver_message", "agent:1").map((row) => row.id)).toEqual([
    "a",
  ]);
});
