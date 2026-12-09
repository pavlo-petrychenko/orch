import { expect, test } from "bun:test";

import { EventListInputSchema } from "./eventList.schema.ts";

test("the list filters by orchestrator name and may include finished events", () => {
  expect(EventListInputSchema.safeParse({}).success).toBe(true);
  expect(
    EventListInputSchema.safeParse({ orchestrator: "billing", all: true }).success,
  ).toBe(true);
  expect(EventListInputSchema.safeParse({ orchestrator: "" }).success).toBe(false);
  expect(EventListInputSchema.safeParse({ limit: 5 }).success).toBe(false);
});
