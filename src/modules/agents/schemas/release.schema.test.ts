import { expect, test } from "bun:test";

import { ReleaseInputSchema } from "./release.schema.ts";

test("the release input refuses unknown keys", () => {
  expect(ReleaseInputSchema.safeParse({ unexpected: 1 }).success).toBe(false);
});
