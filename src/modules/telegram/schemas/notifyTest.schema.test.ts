import { expect, test } from "bun:test";

import { NotifyTestInputSchema } from "./notifyTest.schema.ts";

test("the test message needs text", () => {
  expect(NotifyTestInputSchema.safeParse({ text: "x" }).success).toBe(true);
  expect(NotifyTestInputSchema.safeParse({ text: "" }).success).toBe(false);
});
