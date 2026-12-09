import { expect, test } from "bun:test";

import { joinAbs } from "@/core/utils/paths.utils.ts";
import { configFrom } from "@/testing/fixtures/journal.fixture.ts";
import {
  makeLifecycleHarness,
  REPO,
  WORKSPACE,
} from "@/testing/fixtures/lifecycle.fixture.ts";
import { TEST_PATHS } from "@/testing/fixtures/testGateways.fixture.ts";

const HOME = joinAbs(TEST_PATHS.home, "orchestrators", "t1");

test("new renders the home, starts claude in the workspace with its flags and labels the terminal", async () => {
  const h = makeLifecycleHarness(
    configFrom({ orchestrators: { extra_args: ["--model", "haiku"] } }),
  );

  const created = await h.call("orchestrators.new", {
    name: "t1",
    workspace: WORKSPACE,
    scope: [REPO],
  });

  expect(created.ok && created.value).toMatchObject({
    name: "t1",
    home: HOME,
    started: true,
    terminal: "terminal-1",
  });
  expect(
    [...h.fs.files.keys()].filter((path) => path.startsWith(HOME)).toSorted(),
  ).toEqual([`${HOME}/CLAUDE.md`, `${HOME}/todo.md`]);
  expect(await h.fs.exists(joinAbs(HOME, "notes"))).toBe(true);
  const space = h.herdrApp.spaces[0];
  expect(space?.folder).toBe(WORKSPACE);
  expect(space?.argv).toEqual([
    "env",
    "CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD=1",
    "claude",
    "--session-id",
    "00000000-0000-4000-8000-000000000001",
    "--add-dir",
    HOME,
    "--add-dir",
    REPO,
    "--model",
    "haiku",
    "--",
  ]);
  const id = h.projections.orchestratorByName("t1")?.id ?? "";
  expect(h.herdrCore.labelled).toEqual([
    { terminalId: "terminal-1", labels: { "orch.orchestrator": id } },
  ]);
});

test("a name in use, a missing workspace or a missing scope folder is refused", async () => {
  const h = makeLifecycleHarness();
  await h.newOrchestrator();

  const taken = await h.call("orchestrators.new", { name: "t1", workspace: WORKSPACE });
  const noWorkspace = await h.call("orchestrators.new", {
    name: "t2",
    workspace: "/nope",
  });
  const noScope = await h.call("orchestrators.new", {
    name: "t3",
    workspace: WORKSPACE,
    scope: ["/nope"],
  });
  const relative = await h.call("orchestrators.new", { name: "t4", workspace: "ws" });

  expect(taken.ok ? "" : taken.error.code).toBe("conflict");
  expect(noWorkspace.ok ? "" : noWorkspace.error.code).toBe("not_found");
  expect(noScope.ok ? "" : noScope.error.code).toBe("not_found");
  expect(relative.ok ? "" : relative.error.code).toBe("invalid_input");
});

test("a failed start still creates the orchestrator, for the supervisor to start", async () => {
  const h = makeLifecycleHarness();
  h.herdrApp.failNext("herdr is down");

  const created = await h.call("orchestrators.new", { name: "t1", workspace: WORKSPACE });

  expect(created.ok && created.value).toMatchObject({
    started: false,
    terminal: null,
    error: "Herdr did not open a space: herdr is down",
  });
  expect(h.projections.orchestratorByName("t1")?.managed?.sessionId).toBe(
    "00000000-0000-4000-8000-000000000001",
  );
});

test("the home's files are never overwritten", async () => {
  const h = makeLifecycleHarness();
  await h.fs.writeFile(joinAbs(HOME, "todo.md"), "mine");

  await h.newOrchestrator();

  expect(h.fs.files.get(`${HOME}/todo.md`)).toBe("mine");
});

test("a workspace id starts claude in its folder, with the repos directly under it as scope", async () => {
  const h = makeLifecycleHarness(configFrom({ workspaces: { ws: { path: "~/ws" } } }));
  const other = joinAbs(WORKSPACE, "lib");
  await h.fs.mkdir(joinAbs(other, ".git"));
  await h.fs.mkdir(joinAbs(WORKSPACE, "docs"));
  await h.fs.mkdir(joinAbs(WORKSPACE, "app-wt"));
  await h.fs.writeFile(joinAbs(WORKSPACE, "app-wt", ".git"), "gitdir: ../app/.git");
  await h.fs.mkdir(joinAbs(WORKSPACE, "docs", "nested", ".git"));

  const created = await h.call("orchestrators.new", { name: "t1", workspace: "ws" });

  expect(created.ok && created.value).toMatchObject({ workspace: WORKSPACE });
  expect(h.projections.orchestratorByName("t1")?.managed?.scope).toEqual([REPO, other]);
  expect(h.herdrApp.spaces[0]?.folder).toBe(WORKSPACE);
  expect(h.herdrApp.spaces[0]?.argv).toContain(other);
});

test("a repo found in the workspace and named in scope is added once", async () => {
  const h = makeLifecycleHarness();

  await h.call("orchestrators.new", { name: "t1", workspace: WORKSPACE, scope: [REPO] });

  expect(h.projections.orchestratorByName("t1")?.managed?.scope).toEqual([REPO]);
});

test("other works in the orchestrator's own home, with no repos", async () => {
  const h = makeLifecycleHarness();

  const created = await h.call("orchestrators.new", { name: "t1", workspace: "other" });

  expect(created.ok && created.value).toMatchObject({ workspace: HOME, home: HOME });
  const managed = h.projections.orchestratorByName("t1")?.managed;
  expect(managed?.scope).toEqual([]);
  expect(managed?.launch.cwd).toBe(HOME);
  expect(managed?.launch.flags).toEqual([]);
  expect(h.herdrApp.spaces[0]?.folder).toBe(HOME);
  expect(h.fs.files.get(`${HOME}/CLAUDE.md`)).toContain("You have no workspace");
});

test("a word that is no workspace id is refused with the ids it could be", async () => {
  const h = makeLifecycleHarness(
    configFrom({
      workspaces: { acme: { path: "~/acme" }, personal: { path: "~/personal" } },
    }),
  );

  const refused = await h.call("orchestrators.new", { name: "t1", workspace: "nope" });

  expect(refused.ok ? "" : refused.error).toMatchObject({
    code: "invalid_input",
    message: expect.stringContaining("acme, personal, other"),
  });
});

const CONFIG_ARGS = ["--model", "opus", "--effort", "high"];

function flagsOf(h: ReturnType<typeof makeLifecycleHarness>): readonly string[] {
  return h.projections.orchestratorByName("t1")?.managed?.launch.flags ?? [];
}

test("a model replaces the config's --model and keeps its other flags", async () => {
  const h = makeLifecycleHarness(
    configFrom({ orchestrators: { extra_args: CONFIG_ARGS } }),
  );

  await h.call("orchestrators.new", {
    name: "t1",
    workspace: WORKSPACE,
    scope: [REPO],
    model: "fable",
  });

  expect(flagsOf(h)).toEqual([
    "--add-dir",
    HOME,
    "--add-dir",
    REPO,
    "--model",
    "fable",
    "--effort",
    "high",
  ]);
  expect(h.herdrApp.spaces[0]?.argv).toContain("fable");
  expect(h.herdrApp.spaces[0]?.argv).not.toContain("opus");
});

test("no model leaves the config's flags exactly as they are", async () => {
  const h = makeLifecycleHarness(
    configFrom({ orchestrators: { extra_args: CONFIG_ARGS } }),
  );

  await h.call("orchestrators.new", { name: "t1", workspace: WORKSPACE, scope: [REPO] });

  expect(flagsOf(h)).toEqual(["--add-dir", HOME, "--add-dir", REPO, ...CONFIG_ARGS]);
});

test("a model with no --model in the config is added to the config's flags", async () => {
  const h = makeLifecycleHarness(
    configFrom({ orchestrators: { extra_args: ["--effort", "high"] } }),
  );

  await h.call("orchestrators.new", {
    name: "t1",
    workspace: "other",
    model: "opus",
  });

  expect(flagsOf(h)).toEqual(["--effort", "high", "--model", "opus"]);
});
