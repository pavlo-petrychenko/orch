import { expect, test } from "bun:test";

import { StatusInputSchema } from "./status.schema.ts";

test("the status input takes its optional fields and refuses unknown keys", () => {
  expect(StatusInputSchema.safeParse({}).success).toBe(true);
  expect(StatusInputSchema.safeParse({ unexpected: 1 }).success).toBe(false);
});
