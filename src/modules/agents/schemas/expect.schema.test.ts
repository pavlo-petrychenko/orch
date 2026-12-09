import { expect, test } from "bun:test";

import { ExpectInputSchema } from "./expect.schema.ts";

test("the expect input refuses unknown keys", () => {
  expect(ExpectInputSchema.safeParse({ unexpected: 1 }).success).toBe(false);
});
