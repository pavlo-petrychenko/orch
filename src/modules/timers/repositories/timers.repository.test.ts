import { expect, test } from "bun:test";

import { makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";

import { TimersRepository } from "./timers.repository.ts";

test("due timers come oldest first; a fired one is neither due nor next, and fires once", () => {
  const { ctx, database } = makeJournalHarness();
  const insert =
    "INSERT INTO timers (id, due_at, kind, entity, entity_version, payload) VALUES (?, ?, 'k', 'e', 0, '{}')";
  database.run(insert, ["b", 20]);
  database.run(insert, ["a", 10]);
  database.run(insert, ["c", 30]);
  const timers = new TimersRepository(ctx);

  expect(timers.due(20).map((timer) => timer.id)).toEqual(["a", "b"]);
  timers.markFired("a", 25);
  timers.markFired("a", 99);

  expect(timers.isFired("a")).toBe(true);
  expect(timers.isFired("missing")).toBe(false);
  expect(timers.nextDueAt()).toBe(20);
  expect(database.query("SELECT fired_at FROM timers WHERE id = 'a'", [])).toEqual([
    { fired_at: 25 },
  ]);
});

test("with nothing scheduled the next due time is null", () => {
  expect(new TimersRepository(makeJournalHarness().ctx).nextDueAt()).toBeNull();
});

test("cancelling the wake_me timers of one orchestrator leaves every other timer pending", () => {
  const { ctx, database } = makeJournalHarness();
  const insert =
    "INSERT INTO timers (id, due_at, kind, entity, entity_version, payload) VALUES (?, ?, ?, 'e', 0, ?)";
  database.run(insert, [
    "mine",
    10,
    "wake_me",
    '{"type":"WakeMeFired","orchestratorId":"o1"}',
  ]);
  database.run(insert, [
    "other",
    10,
    "wake_me",
    '{"type":"WakeMeFired","orchestratorId":"o2"}',
  ]);
  database.run(insert, [
    "flush",
    10,
    "wake.flush",
    '{"type":"WakesFlushDue","orchestratorId":"o1"}',
  ]);
  const timers = new TimersRepository(ctx);

  expect(timers.cancelWakeMe("o1", 50)).toBe(1);
  expect(timers.cancelWakeMe("o1", 60)).toBe(0);

  expect(timers.isFired("mine")).toBe(true);
  expect(timers.isFired("other")).toBe(false);
  expect(timers.isFired("flush")).toBe(false);
});
