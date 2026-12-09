import { expect, test } from "bun:test";

import { StatusSetInputSchema } from "./statusSet.schema.ts";

test("the statusSet input refuses unknown keys", () => {
  expect(StatusSetInputSchema.safeParse({ unexpected: 1 }).success).toBe(false);
});
