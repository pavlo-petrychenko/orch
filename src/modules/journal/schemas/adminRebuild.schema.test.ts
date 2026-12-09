import { expect, test } from "bun:test";

import {
  AdminRebuildInputSchema,
  AdminRebuildOutputSchema,
} from "./adminRebuild.schema.ts";

test("rebuild takes no input and reports non-negative counts", () => {
  expect(AdminRebuildInputSchema.safeParse({ force: true }).success).toBe(false);
  const counts = {
    events: 1,
    orchestrators: 1,
    wakes: 0,
    chains: 0,
    terminals: 0,
    agents: 0,
    queueEvents: 0,
  };
  expect(AdminRebuildOutputSchema.parse(counts)).toEqual(counts);
  expect(AdminRebuildOutputSchema.safeParse({ ...counts, wakes: -1 }).success).toBe(
    false,
  );
});
