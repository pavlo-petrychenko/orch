import { expect, test } from "bun:test";

import { PlansSyncInputSchema, PlansSyncOutputSchema } from "./plansSync.schema.ts";

test("a sync takes a dry-run flag and nothing else", () => {
  expect(PlansSyncInputSchema.safeParse({}).success).toBe(true);
  expect(PlansSyncInputSchema.safeParse({ dryRun: true }).success).toBe(true);
  expect(PlansSyncInputSchema.safeParse({ dryRun: "yes" }).success).toBe(false);
  expect(PlansSyncInputSchema.safeParse({ extra: 1 }).success).toBe(false);
});

test("the result names each plan it changed and the action", () => {
  const row = {
    terminal: "t1",
    planId: "p-aaaaaa",
    version: 1,
    reviewId: "r1",
    title: "T",
    status: "pending",
    action: "open",
    eventId: null,
  };
  const output = { dryRun: true, terminals: 1, rows: [row], ignored: [], problem: null };

  expect(PlansSyncOutputSchema.safeParse(output).success).toBe(true);
  expect(
    PlansSyncOutputSchema.safeParse({ ...output, rows: [{ ...row, action: "delete" }] })
      .success,
  ).toBe(false);
});
