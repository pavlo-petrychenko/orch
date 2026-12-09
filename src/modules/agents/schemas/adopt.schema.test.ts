import { expect, test } from "bun:test";

import { AdoptInputSchema } from "./adopt.schema.ts";

test("the adopt input refuses unknown keys", () => {
  expect(AdoptInputSchema.safeParse({ unexpected: 1 }).success).toBe(false);
});
