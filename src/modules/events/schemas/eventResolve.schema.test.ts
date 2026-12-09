import { expect, test } from "bun:test";

import { EventResolveInputSchema } from "./eventResolve.schema.ts";

test("resolve takes an id and an optional short reason", () => {
  expect(EventResolveInputSchema.safeParse({ id: "ev_1" }).success).toBe(true);
  expect(EventResolveInputSchema.safeParse({ id: "ev_1", reason: "done" }).success).toBe(
    true,
  );
  expect(
    EventResolveInputSchema.safeParse({ id: "ev_1", reason: "x".repeat(201) }).success,
  ).toBe(false);
  expect(EventResolveInputSchema.safeParse({ reason: "done" }).success).toBe(false);
});
