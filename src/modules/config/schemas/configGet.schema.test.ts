import { expect, test } from "bun:test";

import { ConfigGetInputSchema, ConfigRecordSchema } from "./configGet.schema.ts";

test("config get takes an optional path; a config record is a JSON object", () => {
  expect(ConfigGetInputSchema.safeParse({}).success).toBe(true);
  expect(ConfigGetInputSchema.safeParse({ path: "" }).success).toBe(false);
  expect(ConfigRecordSchema.safeParse({ a: { b: [1] } }).success).toBe(true);
  expect(ConfigRecordSchema.safeParse([1]).success).toBe(false);
});
