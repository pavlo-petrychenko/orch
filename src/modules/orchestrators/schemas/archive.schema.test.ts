import { expect, test } from "bun:test";

import { ArchiveInputSchema } from "./archive.schema.ts";

test("an archive names the orchestrator", () => {
  expect(ArchiveInputSchema.safeParse({ name: "t1" }).success).toBe(true);
  expect(ArchiveInputSchema.safeParse({}).success).toBe(false);
});
