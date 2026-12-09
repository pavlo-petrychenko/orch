import { expect, test } from "bun:test";

import {
  fillTemplate,
  outputTail,
  renderCommand,
  splitCommand,
} from "./commandTemplate.utils.ts";

const VALUES = {
  branch: "ABC-1_lane",
  folder: "/ws/website-lane",
  base: "master",
  services: "api frontend",
  name: "lane",
};

test("golden: the default git command and the website make command", () => {
  expect(renderCommand("git worktree add -b {branch} {folder} {base}", VALUES)).toEqual({
    ok: true,
    value: ["git", "worktree", "add", "-b", "ABC-1_lane", "/ws/website-lane", "master"],
  });
  expect(
    renderCommand(
      'make worktree branch={branch} folder={name} services="{services}" base={base}',
      VALUES,
    ),
  ).toEqual({
    ok: true,
    value: [
      "make",
      "worktree",
      "branch=ABC-1_lane",
      "folder=lane",
      "services=api frontend",
      "base=master",
    ],
  });
});

test("quotes group words and may be empty; an unclosed quote or empty line is refused", () => {
  expect(splitCommand(`a  'b c' "" d`)).toEqual({
    ok: true,
    value: ["a", "b c", "", "d"],
  });
  expect(splitCommand('a "b').ok).toBe(false);
  expect(splitCommand("   ").ok).toBe(false);
  expect(renderCommand('x "y', VALUES).ok).toBe(false);
});

test("an unknown placeholder is an error, not text", () => {
  expect(fillTemplate("{repo_parent}/{repo_name}-{name}", VALUES)).toEqual({
    ok: false,
    error: "unknown placeholder {repo_parent} in: {repo_parent}/{repo_name}-{name}",
  });
  expect(renderCommand("git {brnch}", VALUES).ok).toBe(false);
});

test("the tail keeps the last non-empty lines of both streams", () => {
  expect(outputTail("one\n\ntwo\n", "fatal: three\n", 2)).toBe("two\nfatal: three");
});
