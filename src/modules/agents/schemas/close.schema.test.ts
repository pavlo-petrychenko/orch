import { expect, test } from "bun:test";

import { CloseInputSchema } from "./close.schema.ts";

test("a close keeps the worktree by default", () => {
  expect(CloseInputSchema.parse({ agent: "lane" })).toEqual({
    agent: "lane",
    remove_worktree: false,
  });
});
