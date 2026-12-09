import { expect, test } from "bun:test";

import { EventShowInputSchema } from "./eventShow.schema.ts";

test("show takes exactly an event id", () => {
  expect(EventShowInputSchema.safeParse({ id: "ev_1" }).success).toBe(true);
  expect(EventShowInputSchema.safeParse({ id: "" }).success).toBe(false);
  expect(EventShowInputSchema.safeParse({ id: "ev_1", full: true }).success).toBe(false);
});
