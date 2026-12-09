import { expect, test } from "bun:test";

import { joinAbs } from "@/core/utils/paths.utils.ts";
import { TerminalWatchService } from "@/modules/agents/services/terminalWatch.service.ts";
import {
  type LifecycleHarness,
  makeLifecycleHarness,
  REPO,
  WORKSPACE,
} from "@/testing/fixtures/lifecycle.fixture.ts";

const WORKTREE = joinAbs(WORKSPACE, "app-lane");

async function lostAgent(): Promise<{ h: LifecycleHarness; orchestrator: string }> {
  const h = makeLifecycleHarness();
  const orchestrator = await h.newOrchestrator();
  await h.call(
    "agents.spawn",
    { name: "lane", repo: REPO, branch: "b", brief: "go" },
    orchestrator,
  );
  await h.dispatch();
  await h.settle();
  await h.sessionStart("terminal-2");
  return { h, orchestrator };
}

test("only a lost agent is resumed", async () => {
  const { h, orchestrator } = await lostAgent();

  const working = await h.call("agents.resume", { agent: "lane" }, orchestrator);

  expect(working.ok ? "" : working.error.code).toBe("conflict");
});

test("a lost agent resumes its session in a new space in its worktree, with the flags it had", async () => {
  const { h, orchestrator } = await lostAgent();
  h.claudeFiles.setTranscriptPath(
    WORKTREE,
    "session-of-terminal-2",
    joinAbs(WORKTREE, "t.jsonl"),
  );
  h.herdrCore.finish("terminal-2");
  await new TerminalWatchService(h.ctx).reconcile();
  expect(h.agents.live()[0]?.state).toBe("lost");

  const resumed = await h.call("agents.resume", { agent: "lane" }, orchestrator);

  expect(resumed.ok && resumed.value).toMatchObject({
    state: "spawning",
    terminal: "terminal-3",
  });
  const [first, second] = h.herdrApp.spaces.slice(1);
  expect(second?.folder).toBe(WORKTREE);
  expect(first?.argv.slice(0, 2)).toEqual(["claude", "--session-id"]);
  expect(second?.argv).toEqual([
    "claude",
    "--resume",
    "session-of-terminal-2",
    ...(first?.argv.slice(3) ?? []),
  ]);
  await h.sessionStart("terminal-3");
  expect(h.agents.live()[0]?.state).toBe("working");
});

test("an agent whose worktree is gone is not resumed", async () => {
  const { h, orchestrator } = await lostAgent();
  h.herdrCore.finish("terminal-2");
  await new TerminalWatchService(h.ctx).reconcile();
  await h.fs.remove(WORKTREE);

  const resumed = await h.call("agents.resume", { agent: "lane" }, orchestrator);

  expect(resumed.ok ? "" : resumed.error.code).toBe("not_found");
});
