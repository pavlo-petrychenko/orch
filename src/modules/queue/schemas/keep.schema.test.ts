import { expect, test } from "bun:test";

import { KeepInputSchema } from "./keep.schema.ts";

test("keep takes an event and nothing else", () => {
  expect(KeepInputSchema.safeParse({ id: "ev_1" }).success).toBe(true);
  expect(KeepInputSchema.safeParse({ id: "ev_1", days: 3 }).success).toBe(false);
});
