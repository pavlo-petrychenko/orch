import { expect, test } from "bun:test";

import { JsonValueSchema } from "./json.schema.ts";

test("accepts every JSON value, nested", () => {
  for (const value of [null, true, 3, "x", [1, [2]], { a: { b: [null] } }]) {
    expect(JsonValueSchema.safeParse(value).success).toBe(true);
  }
});

test("refuses what JSON cannot carry", () => {
  expect(JsonValueSchema.safeParse(undefined).success).toBe(false);
  expect(JsonValueSchema.safeParse(() => 1).success).toBe(false);
  expect(JsonValueSchema.safeParse({ a: undefined }).success).toBe(false);
});
