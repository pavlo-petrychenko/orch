import { expect, test } from "bun:test";

import { WakeMeInputSchema } from "./wakeMe.schema.ts";

test("wake_me needs a reason and exactly one of in or at", () => {
  expect(WakeMeInputSchema.safeParse({ in: "3s", reason: "r" }).success).toBe(true);
  expect(
    WakeMeInputSchema.safeParse({ at: "2026-01-01T00:00:00Z", reason: "r" }).success,
  ).toBe(true);
  expect(WakeMeInputSchema.safeParse({ in: "3s", at: "x", reason: "r" }).success).toBe(
    false,
  );
  expect(WakeMeInputSchema.safeParse({ reason: "r" }).success).toBe(false);
  expect(WakeMeInputSchema.safeParse({ in: "3s" }).success).toBe(false);
});
