import { expect, test } from "bun:test";

import { pruneSends, rateWaitMs } from "./rateWindow.utils.ts";

const limits = { perSecond: 1, perMinute: 3 };

test("one per second, three per minute, and a 429 block", () => {
  expect(rateWaitMs([], 0, limits, 0)).toBe(0);
  expect(rateWaitMs([1000], 1400, limits, 0)).toBe(600);
  expect(rateWaitMs([0, 2000, 4000], 5000, limits, 0)).toBe(55_000);
  expect(rateWaitMs([], 0, limits, 7000)).toBe(7000);
});

test("sends older than a minute are pruned", () => {
  expect(pruneSends([0, 30_000, 61_000], 61_000)).toEqual([30_000, 61_000]);
});
