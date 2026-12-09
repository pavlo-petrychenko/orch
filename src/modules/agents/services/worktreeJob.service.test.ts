import { expect, test } from "bun:test";

import type { OutboxRow } from "@/modules/outbox/index.ts";
import { makeLifecycleHarness, REPO } from "@/testing/fixtures/lifecycle.fixture.ts";

function row(payload: OutboxRow["payload"]): OutboxRow {
  return {
    id: "ob-1",
    channel: "worktree_job",
    target: "x",
    payload,
    attempts: 0,
    nextAt: 0,
  };
}

async function spawnFour(h: ReturnType<typeof makeLifecycleHarness>): Promise<void> {
  const orchestrator = await h.newOrchestrator();
  for (const name of ["a1", "a2", "a3", "a4"]) {
    // Spawns are sequential on purpose: each call returns once its row is written.
    // oxlint-disable-next-line no-await-in-loop
    await h.call(
      "agents.spawn",
      { name, repo: REPO, branch: name, brief: "go" },
      orchestrator,
    );
  }
}

test("at most worktree_parallel jobs run at once; the rest wait their turn", async () => {
  const h = makeLifecycleHarness();
  h.holdJobs();
  await spawnFour(h);

  await h.dispatch();
  expect(h.running()).toHaveLength(3);

  for (const job of h.running()) job.end({ stdout: "", stderr: "", exitCode: 0 });
  await h.settle();
  expect(h.running()).toHaveLength(1);
  h.running()[0]?.end({ stdout: "", stderr: "", exitCode: 0 });
  await h.settle();

  expect(h.peakJobs()).toBe(3);
  const states = h.agents
    .live()
    .map((agent) => `${agent.name}:${agent.state}:${agent.terminalId}`);
  expect(states).toEqual([
    "a1:spawning:terminal-2",
    "a2:spawning:terminal-3",
    "a3:spawning:terminal-4",
    "a4:spawning:terminal-5",
  ]);
});

test("a failed worktree command makes the agent lost and wakes its orchestrator with the output tail", async () => {
  const h = makeLifecycleHarness();
  h.holdJobs();
  const orchestrator = await h.newOrchestrator();
  await h.call(
    "agents.spawn",
    { name: "a1", repo: REPO, branch: "b", brief: "go" },
    orchestrator,
  );

  await h.dispatch();
  h.running()[0]?.end({ stdout: "", stderr: "fatal: branch b exists\n", exitCode: 128 });
  await h.settle();

  const agent = h.agents.live()[0];
  expect(agent?.state).toBe("lost");
  expect(h.wakes().join("\n")).toContain(
    "worktree job failed: exit 128: fatal: branch b exists",
  );
  expect(h.herdrApp.spaces).toHaveLength(1);
});

test("with no SessionStart within spawn_s the agent goes lost and its orchestrator is woken", async () => {
  const h = makeLifecycleHarness();
  const orchestrator = await h.newOrchestrator();
  await h.call(
    "agents.spawn",
    { name: "a1", repo: REPO, branch: "b", brief: "go" },
    orchestrator,
  );
  await h.dispatch();
  await h.settle();
  expect(h.agents.live()[0]?.state).toBe("spawning");

  h.clock.advanceMs(121_000);
  h.fireTimers();

  expect(h.agents.live()[0]?.state).toBe("lost");
  expect(h.wakes().join("\n")).toContain("no SessionStart");
});

test("a row that is not a worktree job is dropped, and one for a gone agent too", async () => {
  const h = makeLifecycleHarness();

  expect(await h.jobs.deliver([])).toEqual({ kind: "drop", reason: "no row" });
  expect(await h.jobs.deliver([row({ nope: 1 })])).toEqual({
    kind: "drop",
    reason: "not a worktree job",
  });
  await h.jobs.deliver([row({ agentId: "ag-missing" })]);
  await h.jobs.settled();
  expect(await h.jobs.deliver([row({ agentId: "ag-missing" })])).toEqual({
    kind: "drop",
    reason: "nothing waits for it",
  });
});
