import { expect, test } from "bun:test";

import type { JsonValue } from "@/core/types/json.typedefs.ts";

import { ConfigSetInputSchema } from "./configSet.schema.ts";

test("config set needs a path and a JSON value, null included", () => {
  expect(ConfigSetInputSchema.safeParse({ path: "a.b", value: null }).success).toBe(true);
  expect(ConfigSetInputSchema.safeParse({ path: "a.b" }).success).toBe(false);
});

function valueOf(value: JsonValue): JsonValue {
  return ConfigSetInputSchema.parse({ path: "wakes.coalesce_s", value }).value;
}

test("a string that parses as JSON is read as that JSON, as the CLI does", () => {
  expect(["5", "[2,4]", "09:30", 5, null].map(valueOf)).toEqual([
    5,
    [2, 4],
    "09:30",
    5,
    null,
  ]);
});
