import { expect, test } from "bun:test";

import { UiToggleInputSchema } from "./uiToggle.schema.ts";

test("toggle names a Herdr home or leaves it to the default", () => {
  expect(UiToggleInputSchema.parse({ herdrHome: null })).toEqual({ herdrHome: null });
  expect(UiToggleInputSchema.safeParse({}).success).toBe(false);
});
