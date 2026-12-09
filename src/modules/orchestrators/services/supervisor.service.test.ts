import { expect, test } from "bun:test";

import { joinAbs } from "@/core/utils/paths.utils.ts";
import { TerminalWatchService } from "@/modules/agents/index.ts";
import { configFrom } from "@/testing/fixtures/journal.fixture.ts";
import { makeLifecycleHarness, WORKSPACE } from "@/testing/fixtures/lifecycle.fixture.ts";

import { SupervisorService } from "./supervisor.service.ts";

const SESSION = "00000000-0000-4000-8000-000000000001";

test("after a reboot the orchestrator comes back with --resume, the same cwd and every stored flag", async () => {
  const h = makeLifecycleHarness();
  await h.newOrchestrator();
  h.claudeFiles.setTranscriptPath(WORKSPACE, SESSION, joinAbs(WORKSPACE, "t.jsonl"));
  // A reboot: Herdr comes back with no terminals, and hands the old id to a stranger.
  await h.herdrCore.terminalLabel("terminal-1", {
    "orch.orchestrator": "or-someone-else",
  });

  await new TerminalWatchService(h.ctx).reconcile();
  await new SupervisorService(h.ctx).tick();

  const [first, second] = h.herdrApp.spaces;
  expect(second?.folder).toBe(first?.folder);
  expect(second?.argv).toEqual(
    first?.argv.map((arg) => (arg === "--session-id" ? "--resume" : arg)),
  );
  expect(h.projections.orchestratorByName("t1")?.terminalId).toBe("terminal-2");
  expect(second?.task).toContain("orch restarted this session");
});

test("a restart keeps the model the orchestrator was created with", async () => {
  const h = makeLifecycleHarness(
    configFrom({
      orchestrators: { extra_args: ["--model", "opus", "--effort", "high"] },
    }),
  );
  await h.call("orchestrators.new", { name: "t1", workspace: WORKSPACE, model: "fable" });
  h.claudeFiles.setTranscriptPath(WORKSPACE, SESSION, joinAbs(WORKSPACE, "t.jsonl"));
  h.herdrCore.finish("terminal-1");

  await new TerminalWatchService(h.ctx).reconcile();
  await new SupervisorService(h.ctx).tick();

  const restarted = h.herdrApp.spaces[1]?.argv ?? [];
  expect(restarted).toContain("--resume");
  expect(restarted.slice(restarted.indexOf("--model"))).toEqual([
    "--model",
    "fable",
    "--effort",
    "high",
    "--",
  ]);
  expect(restarted).not.toContain("opus");
});

test("a session nobody spoke to starts again new, with the same id", async () => {
  const h = makeLifecycleHarness();
  await h.newOrchestrator();
  h.herdrCore.finish("terminal-1");

  await new TerminalWatchService(h.ctx).reconcile();
  await new SupervisorService(h.ctx).tick();

  expect(h.herdrApp.spaces[1]?.argv).toEqual(h.herdrApp.spaces[0]?.argv);
});

test("a failed restart is tried again only after a pause", async () => {
  const h = makeLifecycleHarness();
  h.herdrApp.failNext("down");
  await h.newOrchestrator().catch(() => "");
  const supervisor = new SupervisorService(h.ctx);
  expect(supervisor.nextDueAt()).toBeNull();

  h.herdrApp.failNext("still down");
  await supervisor.tick();
  await supervisor.tick();
  expect(h.herdrApp.spaces).toHaveLength(0);
  // The start in `orch new` failed once; this one is the second in a row: 1 minute.
  expect(supervisor.nextDueAt()).toBe(h.clock.nowMs() + 60_000);

  h.clock.advanceMs(60_000);
  await supervisor.tick();
  expect(h.herdrApp.spaces).toHaveLength(1);
  expect(supervisor.nextDueAt()).toBeNull();
});
