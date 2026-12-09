import { expect, test } from "bun:test";

import { PlansInputSchema, PlansOutputSchema } from "./plans.schema.ts";

test("the list takes an optional orchestrator and nothing else", () => {
  expect(PlansInputSchema.safeParse({}).success).toBe(true);
  expect(PlansInputSchema.safeParse({ orchestrator: "billing" }).success).toBe(true);
  expect(PlansInputSchema.safeParse({ all: true }).success).toBe(false);
});

test("a row holds the event, the review and the link", () => {
  const row = {
    eventId: "ev_1",
    state: "open",
    title: "Ship it",
    version: 2,
    from: "billing / lane",
    reviewId: "r2",
    url: "http://x",
    createdAt: 5,
    heldUntil: null,
  };

  expect(PlansOutputSchema.safeParse({ now: 9, plans: [row] }).success).toBe(true);
  expect(
    PlansOutputSchema.safeParse({ now: 9, plans: [{ ...row, version: 0 }] }).success,
  ).toBe(false);
});
