import { expect, test } from "bun:test";

import { UiActionInputSchema, UiActionOutputSchema } from "./uiAction.schema.ts";

test("an action takes words only, and its result names an error code orch knows", () => {
  expect(UiActionInputSchema.safeParse({ args: ["e"], extra: 1 }).success).toBe(false);
  const refused = { ok: false, verb: "keep", rev: 1, value: null };

  expect(
    UiActionOutputSchema.safeParse({
      ...refused,
      error: { code: "forbidden", message: "m" },
    }).success,
  ).toBe(true);
  expect(
    UiActionOutputSchema.safeParse({ ...refused, error: { code: "nope", message: "m" } })
      .success,
  ).toBe(false);
});
