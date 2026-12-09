import { expect, test } from "bun:test";

import { RenameInputSchema } from "./rename.schema.ts";

test("the rename input trims the new name, defaults to an agent and refuses unknown keys", () => {
  expect(RenameInputSchema.parse({ target: "t4", name: "  lane  " })).toEqual({
    target: "t4",
    name: "lane",
    orchestrator: false,
  });
  expect(RenameInputSchema.safeParse({ target: "t4", name: "   " }).success).toBe(false);
  expect(RenameInputSchema.safeParse({ target: "t4", name: "x", extra: 1 }).success).toBe(
    false,
  );
});
