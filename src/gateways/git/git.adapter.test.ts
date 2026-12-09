import { afterEach, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";

import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import { joinAbs, tryAbsPath } from "@/core/utils/paths.utils.ts";
import { ProcAdapter } from "@/gateways/process/process.adapter.ts";
import { makeProcFake } from "@/testing/fakes/process.fake.ts";
import { createTempDir, type TempDir } from "@/testing/utils/tempDir.utils.ts";

import { GitAdapter } from "./git.adapter.ts";

let tempDir: TempDir | null = null;

afterEach(() => {
  tempDir?.remove();
  tempDir = null;
});

const proc = new ProcAdapter();

async function makeRepo(): Promise<AbsPath> {
  tempDir = createTempDir("orch-git");
  const repo = joinAbs(tempDir.path, "repo");
  const env = { GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null" };
  await proc.run("git", ["init", "-q", "-b", "main", repo], { env });
  await proc.run(
    "git",
    [
      "-C",
      repo,
      "-c",
      "user.name=t",
      "-c",
      "user.email=t@t",
      "commit",
      "-q",
      "--allow-empty",
      "-m",
      "first",
    ],
    { env },
  );
  return repo;
}

test("a worktree is added on a new branch, reports its branch, and is removed", async () => {
  const repo = await makeRepo();
  const git = new GitAdapter(proc);
  const folder = joinAbs(repo, "..", "repo-lane");

  expect(await git.worktreeAdd(repo, folder, "lane", "main")).toEqual({
    ok: true,
    value: undefined,
  });
  expect(await git.currentBranch(folder)).toEqual({ ok: true, value: "lane" });
  expect(await git.isDirty(folder)).toEqual({ ok: true, value: false });

  writeFileSync(joinAbs(folder, "new.txt"), "x");
  expect(await git.isDirty(folder)).toEqual({ ok: true, value: true });
  expect((await git.worktreeRemove(repo, folder)).ok).toBe(false);
});

test("a clean worktree is removed; a failing command names git's own words", async () => {
  const repo = await makeRepo();
  const git = new GitAdapter(proc);
  const folder = joinAbs(repo, "..", "repo-two");
  await git.worktreeAdd(repo, folder, "two", "main");

  expect(await git.worktreeRemove(repo, folder)).toEqual({ ok: true, value: undefined });
  const again = await git.worktreeAdd(repo, folder, "two", "main");
  expect(again.ok ? "" : again.error.message).toContain("git worktree:");
});

test("a timed-out git is an error, not a throw", async () => {
  const git = new GitAdapter({
    ...makeProcFake(),
    run: () => Promise.reject(new Error("process timed out after 60000ms: git")),
  });
  const result = await git.isDirty(tryAbsPathOrThrow("/nowhere"));

  expect(result).toEqual({
    ok: false,
    error: { message: "process timed out after 60000ms: git" },
  });
});

function tryAbsPathOrThrow(raw: string): AbsPath {
  const path = tryAbsPath(raw);
  if (path === null) throw new Error(`not absolute: ${raw}`);
  return path;
}
