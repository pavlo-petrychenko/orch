import { expect, test } from "bun:test";

import { launchArgv } from "./launchArgv.utils.ts";

const LAUNCH = {
  command: ["claude"],
  flags: [
    "--add-dir",
    "/Users/p/.orch/orchestrators/main",
    "--add-dir",
    "/Users/p/code/acme/website",
    "--model",
    "haiku",
  ],
  cwd: "/Users/p/code/acme",
  env: { DISABLE_X: "1", CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD: "1" },
};

test("golden: a new session and its resume differ only in the session flag", () => {
  const fresh = launchArgv(LAUNCH, { kind: "new", sessionId: "u-1" });
  const resumed = launchArgv(LAUNCH, { kind: "resume", sessionId: "u-1" });

  expect(fresh).toEqual([
    "env",
    "CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD=1",
    "DISABLE_X=1",
    "claude",
    "--session-id",
    "u-1",
    "--add-dir",
    "/Users/p/.orch/orchestrators/main",
    "--add-dir",
    "/Users/p/code/acme/website",
    "--model",
    "haiku",
    "--",
  ]);
  expect(resumed).toEqual(
    fresh.map((token) => (token === "--session-id" ? "--resume" : token)),
  );
});

test("golden: no env means no env prefix", () => {
  expect(
    launchArgv(
      { command: ["claude"], flags: ["--add-dir", "/b"], cwd: "/w", env: {} },
      { kind: "new", sessionId: "u-2" },
    ),
  ).toEqual(["claude", "--session-id", "u-2", "--add-dir", "/b", "--"]);
});
