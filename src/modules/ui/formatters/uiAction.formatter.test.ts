import { expect, test } from "bun:test";

import { formatUiAction, uiActionArgs } from "./uiAction.formatter.ts";

test("the words pass through and the result prints as one JSON line", () => {
  const output = { ok: true, verb: "keep", rev: 3, value: { id: "e" }, error: null };

  expect(uiActionArgs(["e", "--always"])).toEqual({
    ok: true,
    value: { args: ["e", "--always"] },
  });
  expect(formatUiAction(output)).toEqual([JSON.stringify(output)]);
});
