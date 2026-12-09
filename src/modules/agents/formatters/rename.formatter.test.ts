import { expect, test } from "bun:test";

import { formatRename, renameArgs } from "./rename.formatter.ts";

test("rename takes the target, the new name and an optional --orchestrator", () => {
  expect(renameArgs(["lane", "docs"])).toEqual({
    ok: true,
    value: { target: "lane", name: "docs", orchestrator: false },
  });
  expect(renameArgs(["--orchestrator", "billing", "main"])).toEqual({
    ok: true,
    value: { target: "billing", name: "main", orchestrator: true },
  });
  expect([[], ["lane"], ["a", "b", "c"]].map((tokens) => renameArgs(tokens).ok)).toEqual([
    false,
    false,
    false,
  ]);
});

test("the output says what was renamed to what", () => {
  expect(
    formatRename({ kind: "agent", id: "ag-1", name: "docs", previous: "lane" }),
  ).toEqual(["renamed agent lane to docs (ag-1)"]);
});
