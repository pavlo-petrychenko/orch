import { expect, test } from "bun:test";

import { tryAbsPath } from "@/core/utils/paths.utils.ts";

import { repoConfigFor, repoValues } from "./repoConfig.utils.ts";

const HOME = tryAbsPath("/Users/p");
const REPO = tryAbsPath("/Users/p/code/acme/website");
if (HOME === null || REPO === null) throw new Error("not absolute");

const WEBSITE = {
  worktree:
    'make worktree branch={branch} folder={name} services="{services}" base={base}',
  folder: "{repo_parent}/website-{name}",
  base: "master",
  services: "api",
};

test("a repo's entry is found by its path with ~ expanded; any other repo gets git's", () => {
  const repos = { "~/code/acme/website": WEBSITE };

  expect(repoConfigFor(repos, REPO, HOME)).toBe(WEBSITE);
  expect(repoConfigFor(repos, HOME, HOME).worktree).toBe(
    "git worktree add -b {branch} {folder} {base}",
  );
});

test("the values name the repo, its parent and its folder name", () => {
  expect(repoValues(REPO, "lane", "ABC-1", "master", "api")).toEqual({
    repo: "/Users/p/code/acme/website",
    repo_parent: "/Users/p/code/acme",
    repo_name: "website",
    name: "lane",
    branch: "ABC-1",
    base: "master",
    services: "api",
  });
});
