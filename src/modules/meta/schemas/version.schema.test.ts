import { expect, test } from "bun:test";

import { VersionInputSchema, VersionOutputSchema } from "./version.schema.ts";

test("version takes no arguments and answers a version and a protocol", () => {
  expect(VersionInputSchema.safeParse({}).success).toBe(true);
  expect(VersionOutputSchema.safeParse({ version: "0.1.0", protocol: 1 }).success).toBe(
    true,
  );
  expect(VersionOutputSchema.safeParse({ version: "0.1.0" }).success).toBe(false);
});
