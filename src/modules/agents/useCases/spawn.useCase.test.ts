import { expect, test } from "bun:test";

import { joinAbs } from "@/core/utils/paths.utils.ts";
import { configFrom } from "@/testing/fixtures/journal.fixture.ts";
import {
  makeLifecycleHarness,
  REPO,
  WORKSPACE,
} from "@/testing/fixtures/lifecycle.fixture.ts";

const SPAWN = { name: "lane", repo: REPO, branch: "feat-1", brief: "# Do it\n" };

test("a spawn writes the brief, makes the worktree, then starts the session with the brief", async () => {
  const h = makeLifecycleHarness();
  const orchestrator = await h.newOrchestrator();

  const spawned = await h.call("agents.spawn", SPAWN, orchestrator);
  expect(spawned.ok).toBe(true);
  const orchestratorId = h.projections.orchestratorByName("t1")?.id ?? "";
  const agent = h.agents.byName(orchestratorId, "lane");
  expect(agent?.state).toBe("spawning");
  const briefPath = "/home/test/.orch/orchestrators/t1/briefs/lane.md";
  expect(h.fs.files.get(briefPath)).toBe("# Do it\n");

  await h.dispatch();
  await h.settle();

  expect(h.proc.calls.map((call) => [call.command, ...call.args].join(" "))).toEqual([
    `git worktree add -b feat-1 ${WORKSPACE}/app-lane HEAD`,
  ]);
  const space = h.herdrApp.spaces.at(-1);
  expect(String(space?.folder)).toBe(`${WORKSPACE}/app-lane`);
  expect(space?.task).toBe(`Your brief: ${briefPath}. Read it, then start.`);
  expect(space?.argv).toEqual([
    "claude",
    "--session-id",
    "00000000-0000-4000-8000-000000000002",
    "--add-dir",
    "/home/test/.orch/orchestrators/t1/briefs",
    "--",
  ]);

  await h.sessionStart("terminal-2");
  expect(h.agents.byName(orchestratorId, "lane")?.state).toBe("working");
  await h.hook(
    "UserPromptSubmit",
    { prompt: `Your brief: ${briefPath}. Read it, then start.` },
    "terminal-2",
  );
  expect(h.agents.byName(orchestratorId, "lane")?.personActiveUntil).toBeNull();
});

test("a repo outside the workspace and scope is refused", async () => {
  const h = makeLifecycleHarness();
  const orchestrator = await h.newOrchestrator();

  const spawned = await h.call(
    "agents.spawn",
    { ...SPAWN, repo: "/elsewhere/app" },
    orchestrator,
  );

  expect(spawned.ok ? "" : spawned.error.code).toBe("forbidden");
});

test("a folder that is not a git repo, or a taken name, is refused", async () => {
  const h = makeLifecycleHarness();
  const orchestrator = await h.newOrchestrator();
  await h.fs.mkdir(joinAbs(WORKSPACE, "plain"));

  const notRepo = await h.call(
    "agents.spawn",
    { ...SPAWN, repo: `${WORKSPACE}/plain` },
    orchestrator,
  );
  await h.call("agents.spawn", SPAWN, orchestrator);
  const twice = await h.call("agents.spawn", SPAWN, orchestrator);

  expect(notRepo.ok ? "" : notRepo.error.code).toBe("not_found");
  expect(twice.ok ? "" : twice.error.code).toBe("conflict");
});

test("a person names the orchestrator; with no name and no terminal the call is refused", async () => {
  const h = makeLifecycleHarness();
  await h.newOrchestrator();

  const anonymous = await h.call("agents.spawn", SPAWN);
  const named = await h.call("agents.spawn", { ...SPAWN, orchestrator: "t1" });

  expect(anonymous.ok ? "" : anonymous.error.code).toBe("invalid_input");
  expect(named.ok).toBe(true);
});

test("the repo's own worktree command and folder come from config", async () => {
  const h = makeLifecycleHarness(
    configFrom({
      repos: {
        "~/ws/app": {
          worktree:
            'make worktree branch={branch} folder={name} services="{services}" base={base}',
          folder: "{repo_parent}/website-{name}",
          base: "master",
          services: "api",
        },
      },
    }),
  );
  const orchestrator = await h.newOrchestrator();

  await h.call("agents.spawn", SPAWN, orchestrator);
  await h.dispatch();
  await h.settle();

  expect(h.proc.calls[0]?.args).toEqual([
    "worktree",
    "branch=feat-1",
    "folder=lane",
    "services=api",
    "base=master",
  ]);
  expect(h.proc.calls[0]?.options.cwd).toBe(REPO);
});

test("a closed agent's name can be spawned again; a live one's cannot", async () => {
  const h = makeLifecycleHarness();
  const orchestrator = await h.newOrchestrator();
  await h.call("agents.spawn", SPAWN, orchestrator);
  await h.dispatch();
  await h.settle();
  await h.sessionStart("terminal-2");
  const closed = await h.call("agents.close", { agent: SPAWN.name }, orchestrator);

  const again = await h.call("agents.spawn", SPAWN, orchestrator);
  const third = await h.call("agents.spawn", SPAWN, orchestrator);

  expect(closed.ok).toBe(true);
  expect(again.ok).toBe(true);
  expect(third.ok ? "" : third.error.code).toBe("conflict");
  const [live] = h.agents.live();
  expect(h.agents.byName(live?.orchestratorId ?? "", SPAWN.name)?.id).toBe(live?.id);
  expect(h.agents.all().map((agent) => [agent.name, agent.state])).toEqual([
    [SPAWN.name, "closed"],
    [SPAWN.name, "spawning"],
  ]);
});
