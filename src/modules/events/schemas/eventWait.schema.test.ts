import { expect, test } from "bun:test";

import { EventWaitInputSchema, WAIT_STATUSES } from "./eventWait.schema.ts";

test("the timeout is optional and positive", () => {
  expect(EventWaitInputSchema.safeParse({ id: "ev_1" }).success).toBe(true);
  expect(EventWaitInputSchema.safeParse({ id: "ev_1", timeout: 90 }).success).toBe(true);
  expect(EventWaitInputSchema.safeParse({ id: "ev_1", timeout: 0 }).success).toBe(false);
  expect(EventWaitInputSchema.safeParse({ id: "ev_1", timeout: -5 }).success).toBe(false);
});

test("a wait ends in one of seven ways", () => {
  expect(WAIT_STATUSES).toEqual([
    "answered",
    "resolved",
    "expired",
    "ask",
    "message",
    "timeout",
    "handed_back",
  ]);
});
