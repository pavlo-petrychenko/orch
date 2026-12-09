import { expect, test } from "bun:test";

import { ClockAdapter } from "./clock.adapter.ts";

test("reads the wall clock in epoch milliseconds", () => {
  const before = Date.now();
  const now = new ClockAdapter().nowMs();
  expect(now).toBeGreaterThanOrEqual(before);
  expect(now).toBeLessThanOrEqual(Date.now());
});

test("the offset is the machine's own, in whole minutes of ms, and agrees with the Date it came from", () => {
  const at = Date.UTC(2026, 6, 1, 12, 0, 0);
  const offset = new ClockAdapter().utcOffsetMs(at);

  expect(Math.abs(offset) % 60_000).toBe(0);
  expect(new Date(at + offset).getUTCHours()).toBe(new Date(at).getHours());
});

test("sleeps for the time asked", async () => {
  const started = Date.now();
  await new ClockAdapter().sleepMs(20, new AbortController().signal);
  expect(Date.now() - started).toBeGreaterThanOrEqual(15);
});

test("an abort ends the sleep at once, also one that came before it", async () => {
  const clock = new ClockAdapter();
  const controller = new AbortController();
  const started = Date.now();
  const sleeping = clock.sleepMs(60_000, controller.signal);
  controller.abort();
  await sleeping;
  await clock.sleepMs(60_000, controller.signal);
  expect(Date.now() - started).toBeLessThan(1000);
});
