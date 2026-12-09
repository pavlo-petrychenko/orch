import { expect, test } from "bun:test";

import { joinAbs } from "@/core/utils/paths.utils.ts";
import { TerminalWatchService } from "@/modules/agents/services/terminalWatch.service.ts";
import {
  makeLifecycleHarness,
  REPO,
  WORKSPACE,
} from "@/testing/fixtures/lifecycle.fixture.ts";

const WORKTREE = joinAbs(WORKSPACE, "app-lane");
const TRANSCRIPT = joinAbs(WORKSPACE, "lane.jsonl");

async function workingAgent(): Promise<{
  h: ReturnType<typeof makeLifecycleHarness>;
  orchestrator: string;
}> {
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

test("close archives the transcript, kills the terminal, closes the space and keeps the worktree", async () => {
  const { h, orchestrator } = await workingAgent();
  h.claudeFiles.setTranscriptPath(WORKTREE, "session-of-terminal-2", TRANSCRIPT);

  const closed = await h.call("agents.close", { agent: "lane" }, orchestrator);

  const archive = "/home/test/.orch/archive/t1/lane-session-of-terminal-2.jsonl";
  expect(closed.ok ? closed.value : closed.error).toMatchObject({
    archivePath: archive,
    worktree: WORKTREE,
    worktreeRemoved: false,
  });
  expect(h.claudeFiles.archived.map(({ from, to }) => `${from} -> ${to}`)).toEqual([
    `${TRANSCRIPT} -> ${archive}`,
  ]);
  expect(h.herdrCore.killed).toEqual(["terminal-2"]);
  expect(h.herdrApp.closed).toEqual(["space-2"]);
  expect(h.git.removed).toEqual([]);
  expect(h.agents.live()).toEqual([]);
  expect(h.wakes()).toEqual([]);
});

test("remove_worktree removes a clean worktree and never a dirty one", async () => {
  const clean = await workingAgent();
  const removed = await clean.h.call(
    "agents.close",
    { agent: "lane", remove_worktree: true },
    clean.orchestrator,
  );
  expect(clean.h.git.removed).toEqual([WORKTREE]);
  expect(removed.ok && removed.value).toMatchObject({ worktreeRemoved: true });

  const dirty = await workingAgent();
  dirty.h.git.setDirty(WORKTREE);
  const kept = await dirty.h.call(
    "agents.close",
    { agent: "lane", remove_worktree: true },
    dirty.orchestrator,
  );
  expect(dirty.h.git.removed).toEqual([]);
  expect(kept.ok && kept.value).toMatchObject({
    worktreeRemoved: false,
    notes: [
      "no transcript to archive",
      `worktree kept: ${WORKTREE} has uncommitted changes`,
    ],
  });
});

test("a closed agent cannot be closed again", async () => {
  const { h, orchestrator } = await workingAgent();
  await h.call("agents.close", { agent: "lane" }, orchestrator);

  const again = await h.call("agents.close", { agent: "lane" }, orchestrator);

  expect(again).toMatchObject({
    ok: false,
    error: { code: "not_found", message: expect.stringContaining("not found (closed)") },
  });
});

async function lostWithRemovedTerminal() {
  const { h, orchestrator } = await workingAgent();
  h.herdrCore.setStatus("t1", "done");
  h.herdrCore.remove("terminal-2");
  await new TerminalWatchService(h.ctx).reconcile();
  expect(h.agents.live().map((agent) => agent.state)).toEqual(["lost"]);
  return { h, orchestrator };
}

test("closing a lost agent whose terminal is gone archives the transcript and still succeeds", async () => {
  const { h, orchestrator } = await lostWithRemovedTerminal();
  h.claudeFiles.setTranscriptPath(WORKTREE, "session-of-terminal-2", TRANSCRIPT);

  const closed = await h.call("agents.close", { agent: "lane" }, orchestrator);

  const archive = "/home/test/.orch/archive/t1/lane-session-of-terminal-2.jsonl";
  expect(closed.ok ? closed.value : closed.error).toMatchObject({
    archivePath: archive,
    notes: [],
  });
  expect(h.claudeFiles.archived.map(({ to }) => String(to))).toEqual([archive]);
  expect(h.herdrCore.killed).toEqual([]);
  expect(h.agents.live()).toEqual([]);
});

test("closing a lost agent with no transcript left says so and still succeeds", async () => {
  const { h, orchestrator } = await lostWithRemovedTerminal();

  const closed = await h.call("agents.close", { agent: "lane" }, orchestrator);

  expect(closed.ok ? closed.value : closed.error).toMatchObject({
    archivePath: null,
    notes: ["no transcript to archive"],
  });
  expect(h.agents.live()).toEqual([]);
});
