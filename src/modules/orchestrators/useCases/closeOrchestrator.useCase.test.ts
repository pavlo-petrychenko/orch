import { expect, test } from "bun:test";

import { joinAbs } from "@/core/utils/paths.utils.ts";
import { TerminalWatchService } from "@/modules/agents/index.ts";
import { SupervisorService } from "@/modules/orchestrators/services/supervisor.service.ts";
import { WakesService } from "@/modules/wakes/index.ts";
import {
  makeLifecycleHarness,
  REPO,
  WORKSPACE,
} from "@/testing/fixtures/lifecycle.fixture.ts";

const TRANSCRIPT = joinAbs(WORKSPACE, "chat.jsonl");

async function withAgent() {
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

test("closing releases the agents, archives the orchestrator and its transcript, and ends its session", async () => {
  const { h } = await withAgent();
  const sessionId = h.projections.orchestratorByName("t1")?.managed?.sessionId ?? "";
  h.claudeFiles.setTranscriptPath(WORKSPACE, sessionId, TRANSCRIPT);

  const closed = await h.call("orchestrators.close", { name: "t1" });

  const archive = `/home/test/.orch/archive/t1/orchestrator-${sessionId}.jsonl`;
  expect(closed.ok && closed.value).toMatchObject({
    name: "t1",
    alreadyClosed: false,
    agents: ["lane released"],
    transcript: archive,
    notes: [],
  });
  const orchestrator = h.projections.orchestratorByName("t1");
  expect(orchestrator?.closedAt).not.toBeNull();
  expect(orchestrator?.archivedAt).not.toBeNull();
  expect(h.agents.live()).toEqual([]);
  expect(h.herdrCore.killed).toEqual(["terminal-1"]);
  expect(h.herdrApp.closed).toEqual(["space-1"]);
  expect(h.claudeFiles.archived.map(({ from, to }) => `${from} -> ${to}`)).toEqual([
    `${TRANSCRIPT} -> ${archive}`,
  ]);
});

test("agents: close ends their sessions as agent_close does", async () => {
  const { h } = await withAgent();

  const closed = await h.call("orchestrators.close", { name: "t1", agents: "close" });

  expect(closed.ok && closed.value).toMatchObject({ agents: ["lane closed"] });
  expect(h.herdrCore.killed).toContain("terminal-2");
  expect(h.herdrApp.closed).toEqual(["space-2", "space-1"]);
});

test("closing twice is a no-op, and a closed orchestrator is never started again", async () => {
  const { h } = await withAgent();
  await h.call("orchestrators.close", { name: "t1" });
  const killed = [...h.herdrCore.killed];

  const again = await h.call("orchestrators.close", { name: "t1" });
  await new TerminalWatchService(h.ctx).reconcile();
  await new SupervisorService(h.ctx).tick();

  expect(again.ok && again.value).toMatchObject({ alreadyClosed: true, agents: [] });
  expect(h.herdrCore.killed).toEqual(killed);
  expect(h.herdrApp.spaces).toHaveLength(2);
});

test("a step that fails is a note, and the rest still runs", async () => {
  const { h } = await withAgent();
  h.herdrApp.failClose("gone");

  const closed = await h.call("orchestrators.close", { name: "t1" });

  expect(closed.ok && closed.value).toMatchObject({
    notes: ["no transcript to archive", "space space-1 not closed: gone"],
  });
  expect(h.projections.orchestratorByName("t1")?.closedAt).not.toBeNull();
});

test("open wakes are acked, wake_me timers are cancelled and no wake is raised afterwards", async () => {
  const { h } = await withAgent();
  const id = h.projections.orchestratorByName("t1")?.id ?? "";
  const wakes = new WakesService(h.ctx);
  wakes.raise(id, "thing:1", 1, "something happened");
  await h.call("timers.wake_me", { in: "10m", reason: "later", orchestrator: "t1" });

  const closed = await h.call("orchestrators.close", { name: "t1" });
  const raised = wakes.raise(id, "thing:2", 1, "too late");
  h.clock.advanceMs(11 * 60_000);
  h.fireTimers();

  expect(closed.ok && closed.value).toMatchObject({ wakesAcked: 1, timersCancelled: 1 });
  expect(raised).toBeNull();
  expect(h.projections.openWakes(id)).toEqual([]);
  expect(h.wakes().filter((wake) => wake.startsWith("wake_me"))).toEqual([]);
});

test("an orchestrator registered by hand can be closed, with nothing to undo when its terminal is gone", async () => {
  const h = makeLifecycleHarness();
  h.herdrCore.setStatus("t-manual", "idle");
  await h.call("orchestrators.register", { name: "manual" }, "t-manual");
  h.herdrCore.finish("t-manual");
  await new TerminalWatchService(h.ctx).reconcile();

  const closed = await h.call("orchestrators.close", { name: "manual" });

  expect(closed.ok && closed.value).toMatchObject({
    alreadyClosed: false,
    agents: [],
    notes: ["no transcript to archive: orch did not start it"],
  });
  expect(h.herdrCore.killed).toEqual([]);
  expect(h.herdrApp.closed).toEqual([]);
  expect(h.projections.orchestratorByName("manual")?.closedAt).not.toBeNull();
});

test("only a person can close an orchestrator", async () => {
  const h = makeLifecycleHarness();
  const orchestrator = await h.newOrchestrator();

  const refused = await h.call("orchestrators.close", { name: "t1" }, orchestrator);
  const unknown = await h.call("orchestrators.close", { name: "nope" });

  expect(refused.ok).toBe(false);
  expect(unknown.ok ? "" : unknown.error.code).toBe("not_found");
});
