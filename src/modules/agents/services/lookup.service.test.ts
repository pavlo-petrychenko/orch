import { expect, test } from "bun:test";

import { makeLifecycleHarness, REPO } from "@/testing/fixtures/lifecycle.fixture.ts";

import { LookupService } from "./lookup.service.ts";

test("an orchestrator acts for itself only; a person names one that exists", async () => {
  const h = makeLifecycleHarness();
  const terminal = await h.newOrchestrator();
  await h.newOrchestrator("t2");
  const asOrchestrator = new LookupService({
    ...h.ctx,
    caller: { scope: "agent", terminalId: terminal },
  });
  const asPerson = new LookupService(h.ctx);

  expect(asOrchestrator.orchestrator(undefined).ok).toBe(true);
  const other = asOrchestrator.orchestrator("t2");
  expect(other.ok ? "" : other.error.code).toBe("forbidden");
  const missing = asPerson.orchestrator("nope");
  expect(missing.ok ? "" : missing.error.code).toBe("not_found");
});

test("an agent is found by name or id, within its orchestrator only", async () => {
  const h = makeLifecycleHarness();
  const terminal = await h.newOrchestrator();
  await h.call(
    "agents.spawn",
    { name: "lane", repo: REPO, branch: "b", brief: "go" },
    terminal,
  );
  const lookup = new LookupService(h.ctx);
  const own = lookup.orchestrator("t1");
  if (!own.ok) throw new Error(own.error.message);
  const agent = h.agents.live()[0];

  expect(lookup.liveAgent(own.value, "lane").ok).toBe(true);
  expect(lookup.liveAgent(own.value, agent?.id ?? "").ok).toBe(true);
  const unknown = lookup.liveAgent(own.value, "nope");
  expect(unknown.ok ? "" : unknown.error.code).toBe("not_found");
});

test("a released agent's name is not found, and the live agent that took it is", async () => {
  const h = makeLifecycleHarness();
  const terminal = await h.newOrchestrator();
  const spawn = { name: "lane", repo: REPO, branch: "b", brief: "go" };
  await h.call("agents.spawn", spawn, terminal);
  const lookup = new LookupService(h.ctx);
  const own = lookup.orchestrator("t1");
  if (!own.ok) throw new Error(own.error.message);
  await h.call("agents.release", { agent: "lane" }, null);

  const gone = lookup.liveAgent(own.value, "lane");
  await h.call("agents.spawn", spawn, terminal);
  const again = lookup.liveAgent(own.value, "lane");

  expect(gone).toMatchObject({
    ok: false,
    error: {
      code: "not_found",
      message: expect.stringContaining("not found (released)"),
    },
  });
  expect(again).toMatchObject({ ok: true, value: { state: "spawning" } });
});
