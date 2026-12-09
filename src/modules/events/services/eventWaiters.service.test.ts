import { expect, test } from "bun:test";

import { makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";

import { EventWaitersService } from "./eventWaiters.service.ts";

test("a sleep ends when its time is up", async () => {
  const { ctx, clock } = makeJournalHarness();
  const waiters = new EventWaitersService(ctx);

  const sleeping = waiters.sleep("ev1", 1000);
  const waiting = waiters.isWaiting("ev1");
  clock.advanceMs(1000);
  await sleeping;

  expect(waiting).toBe(true);
  expect(waiters.isWaiting("ev1")).toBe(false);
});

test("waking an event ends every sleep on it, and only that event's", async () => {
  const { ctx, clock } = makeJournalHarness();
  const waiters = new EventWaitersService(ctx);
  const first = waiters.sleep("ev1", 60_000);
  const second = waiters.sleep("ev1", 60_000);
  const other = waiters.sleep("ev2", 60_000);

  waiters.wake("ev1");
  await Promise.all([first, second]);

  expect(waiters.isWaiting("ev1")).toBe(false);
  expect(waiters.isWaiting("ev2")).toBe(true);
  expect(clock.sleeping()).toBe(1);
  waiters.wake("ev2");
  await other;
});

test("waking an event nobody waits on does nothing", () => {
  const { ctx } = makeJournalHarness();

  expect(() => new EventWaitersService(ctx).wake("ev9")).not.toThrow();
});
