import { expect, test } from "bun:test";

import { RegisterInputSchema } from "./register.schema.ts";

test("the register input takes its optional fields and refuses unknown keys", () => {
  expect(RegisterInputSchema.safeParse({}).success).toBe(true);
  expect(RegisterInputSchema.safeParse({ unexpected: 1 }).success).toBe(false);
});
