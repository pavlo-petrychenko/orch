import { expect, test } from "bun:test";

import { PlanForwardInputSchema, PlanForwardOutputSchema } from "./planForward.schema.ts";

test("a forward names one event", () => {
  expect(PlanForwardInputSchema.safeParse({ id: "ev_1" }).success).toBe(true);
  expect(PlanForwardInputSchema.safeParse({ id: "" }).success).toBe(false);
});

test("the result says which state the event is in", () => {
  expect(
    PlanForwardOutputSchema.safeParse({
      id: "ev_1",
      state: "open",
      note: "sent to the user",
    }).success,
  ).toBe(true);
  expect(
    PlanForwardOutputSchema.safeParse({ id: "ev_1", state: "gone", note: "" }).success,
  ).toBe(false);
});
