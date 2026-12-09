import { expect, test } from "bun:test";

import { CloseOrchestratorInputSchema } from "./closeOrchestrator.schema.ts";

test("the agents default to release, and only release or close is a choice", () => {
  expect(CloseOrchestratorInputSchema.parse({ name: "t1" })).toEqual({
    name: "t1",
    agents: "release",
  });
  expect(
    CloseOrchestratorInputSchema.safeParse({ name: "t1", agents: "kill" }).success,
  ).toBe(false);
  expect(CloseOrchestratorInputSchema.safeParse({}).success).toBe(false);
});
