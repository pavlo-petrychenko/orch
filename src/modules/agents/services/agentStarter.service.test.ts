import { expect, test } from "bun:test";

import { configFrom } from "@/testing/fixtures/journal.fixture.ts";
import { makeLifecycleHarness, REPO } from "@/testing/fixtures/lifecycle.fixture.ts";

import { AgentStarterService } from "./agentStarter.service.ts";

test("an agent starts with the brief folder and agents.extra_args as its flags", async () => {
  const h = makeLifecycleHarness(
    configFrom({ agents: { extra_args: ["--model", "haiku"] } }),
  );
  const orchestrator = await h.newOrchestrator();
  await h.call(
    "agents.spawn",
    { name: "lane", repo: REPO, branch: "b", brief: "go" },
    orchestrator,
  );
  await h.dispatch();
  await h.settle();

  const agent = h.agents.live()[0];
  expect(agent?.start?.launch.flags).toEqual([
    "--add-dir",
    "/home/test/.orch/orchestrators/t1/briefs",
    "--model",
    "haiku",
  ]);
  expect(h.herdrCore.labelled.at(-1)?.labels).toEqual({
    "orch.owner": agent?.orchestratorId ?? "",
    "orch.agent": agent?.id ?? "",
  });
});

test("an adopted agent is not started by orch", async () => {
  const h = makeLifecycleHarness();
  const orchestrator = await h.newOrchestrator();
  h.herdrCore.setStatus("t-x", "idle");
  const adoptedCall = await h.call(
    "agents.adopt",
    { terminal: "t-x", name: "x", orchestrator: "t1" },
    orchestrator,
  );
  expect(adoptedCall.ok).toBe(true);
  const adopted = h.agents.live()[0];
  if (adopted === undefined) throw new Error("not adopted");

  const started = await new AgentStarterService(h.ctx).start(adopted);

  expect(started.ok ? "" : started.error).toBe(
    "agent x was adopted, not spawned by orch",
  );
});
