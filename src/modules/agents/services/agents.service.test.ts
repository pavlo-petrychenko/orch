import { expect, test } from "bun:test";

import { AgentRepository } from "@/modules/journal/index.ts";
import { makeSignalsHarness, AGENT_ID } from "@/testing/fixtures/signals.fixture.ts";

import { AgentsService } from "./agents.service.ts";

test("observe appends only a change, and wakes at once for a state the orchestrator owns", () => {
  const harness = makeSignalsHarness();
  const service = new AgentsService(harness.ctx);
  const agents = new AgentRepository(harness.ctx);
  const agent = agents.byId(AGENT_ID);
  if (agent === null) throw new Error("no agent");

  const same = service.observe(agent, { kind: "tool", toolName: "Read" }, "test");
  const stopped = service.observe(agent, { kind: "stop", backgroundTasks: 0 }, "test");

  expect(same).toBe(agent);
  expect(stopped.state).toBe("turn_ended");
  expect(harness.wakes()).toEqual([
    "turn_ended | agent lane: turn ended with no declaration",
  ]);
});

test("the activity probe is true while an agent is not released", () => {
  const harness = makeSignalsHarness();
  const probe = new AgentsService(harness.ctx).activityProbe();

  expect(probe.isActive()).toBe(true);
});
