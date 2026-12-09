import { expect, test } from "bun:test";

import { formatSpawn, spawnArgs } from "./spawn.formatter.ts";

test("spawn takes the name first, requires --repo and --branch, and passes only given flags", () => {
  expect(
    spawnArgs(["lane", "--repo", "/r", "--branch", "b", "--brief-file", "/f.md"]),
  ).toEqual({
    ok: true,
    value: { name: "lane", repo: "/r", branch: "b", briefFile: "/f.md" },
  });
  expect(spawnArgs(["--repo", "/r"]).ok).toBe(false);
  expect(spawnArgs(["lane", "--repo", "/r"]).ok).toBe(false);
});

test("the spawn output names the agent, its worktree and brief", () => {
  expect(
    formatSpawn({
      agentId: "ag-1",
      name: "lane",
      orchestrator: "t1",
      state: "spawning",
      worktree: "/w",
      briefPath: "/b.md",
    }),
  ).toEqual(["spawning agent lane (ag-1) for t1", "worktree /w", "brief /b.md"]);
});
