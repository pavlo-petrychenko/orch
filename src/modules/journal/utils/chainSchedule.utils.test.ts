import { expect, test } from "bun:test";

import { configFrom } from "@/testing/fixtures/journal.fixture.ts";

import {
  chainStepAction,
  chainStepAt,
  chainStepOffsetMs,
  telegramStep,
  timingsFrom,
} from "./chainSchedule.utils.ts";

const MIN = 60_000;
const timings = timingsFrom(configFrom({}).wakes);

test("the default chain: send, resend at 2 and 4, Telegram at 6, then every 15 minutes", () => {
  expect(timings).toEqual({
    coalesceMs: 5000,
    resendOffsetsMs: [2 * MIN, 4 * MIN],
    telegramAfterMs: 6 * MIN,
    repeatEveryMs: 15 * MIN,
  });
  expect(telegramStep(timings)).toBe(3);
  expect(
    [0, 1, 2, 3, 4, 5].map((step) => chainStepOffsetMs(step, timings) / MIN),
  ).toEqual([0, 2, 4, 6, 21, 36]);
  expect([1, 3, 4].map((step) => chainStepAction(step, timings))).toEqual([
    "resend",
    "telegram",
    "resend",
  ]);
});

test("chainStepAt jumps to the latest step that is due, never below the floor", () => {
  expect(chainStepAt(5 * MIN, 1, timings)).toBe(2);
  expect(chainStepAt(40 * MIN, 1, timings)).toBe(5);
  expect(chainStepAt(0, 1, timings)).toBe(1);
});
