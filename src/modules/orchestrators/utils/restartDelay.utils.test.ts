import { expect, test } from "bun:test";

import { restartDelayMs } from "./restartDelay.utils.ts";

test("the pause doubles from 30 s and stops at 5 minutes", () => {
  expect([1, 2, 3, 4, 5, 9].map(restartDelayMs)).toEqual([
    30_000, 60_000, 120_000, 240_000, 300_000, 300_000,
  ]);
});

test("no failure yet counts as the first", () => {
  expect(restartDelayMs(0)).toBe(30_000);
});
