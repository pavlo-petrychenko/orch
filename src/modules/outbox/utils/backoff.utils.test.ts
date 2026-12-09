import { expect, test } from "bun:test";

import { backoffMs } from "./backoff.utils.ts";

test("each failed attempt waits the next step of the schedule, then gives up", () => {
  const schedule = [5, 30, 120];
  expect([1, 2, 3, 4].map((attempts) => backoffMs(attempts, schedule))).toEqual([
    5000,
    30_000,
    120_000,
    null,
  ]);
});
