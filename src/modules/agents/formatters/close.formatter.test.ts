import { expect, test } from "bun:test";

import { closeArgs, formatClose } from "./close.formatter.ts";

test("close keeps the worktree unless --remove-worktree is given", () => {
  expect(closeArgs(["lane"])).toEqual({
    ok: true,
    value: { agent: "lane", remove_worktree: false },
  });
  expect(closeArgs(["lane", "--remove-worktree", "--orchestrator", "t1"])).toEqual({
    ok: true,
    value: { agent: "lane", remove_worktree: true, orchestrator: "t1" },
  });
  expect(closeArgs(["--remove-worktree"]).ok).toBe(false);
});

test("the close output says what happened to the worktree and the transcript", () => {
  const output = {
    agentId: "ag-1",
    name: "lane",
    archivePath: "/a.jsonl",
    worktree: "/w",
    worktreeRemoved: false,
    notes: ["worktree kept: /w has uncommitted changes"],
  };
  expect(formatClose(output)).toEqual([
    "closed agent lane (ag-1); worktree /w kept",
    "transcript /a.jsonl",
    "worktree kept: /w has uncommitted changes",
  ]);
  expect(
    formatClose({ ...output, worktree: null, archivePath: null, notes: [] }),
  ).toEqual(["closed agent lane (ag-1); no worktree", "transcript not archived"]);
  expect(formatClose({ ...output, worktreeRemoved: true, notes: [] })[0]).toContain(
    "removed",
  );
});
