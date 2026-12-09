import { expect, test } from "bun:test";

import { SnoozeInputSchema } from "./snooze.schema.ts";

test("a snooze is a whole, positive number of milliseconds", () => {
  expect(SnoozeInputSchema.safeParse({ id: "e", forMs: 60_000 }).success).toBe(true);
  expect(SnoozeInputSchema.safeParse({ id: "e", forMs: 0 }).success).toBe(false);
  expect(SnoozeInputSchema.safeParse({ id: "e", forMs: 1.5 }).success).toBe(false);
});
