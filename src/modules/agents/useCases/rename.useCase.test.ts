import { describe, expect, test } from "bun:test";

import {
  AgentRepository,
  AppendService,
  ProjectionsRepository,
  RebuildService,
} from "@/modules/journal/index.ts";
import {
  AGENT_ID,
  makeSignalsHarness,
  ORCH_ID,
} from "@/testing/fixtures/signals.fixture.ts";

describe("rename an agent", () => {
  test("by name or id, the agent keeps its id, state and version, and the new name survives a rebuild", async () => {
    const harness = makeSignalsHarness();
    const agents = new AgentRepository(harness.ctx);
    const before = agents.byId(AGENT_ID);

    const byName = await harness.call(
      "agents.rename",
      { target: "lane", name: "docs" },
      null,
    );
    const byId = await harness.call(
      "agents.rename",
      { target: AGENT_ID, name: "docs-2" },
      null,
    );
    new RebuildService(harness.ctx).rebuild();

    expect(byName).toEqual({
      ok: true,
      value: { kind: "agent", id: AGENT_ID, name: "docs", previous: "lane" },
    });
    expect(byId).toMatchObject({ ok: true, value: { name: "docs-2", previous: "docs" } });
    expect(agents.byId(AGENT_ID)).toMatchObject({
      name: "docs-2",
      version: before?.version,
      state: before?.state,
      terminalId: before?.terminalId,
    });
    expect(agents.byName(ORCH_ID, "lane")).toBeNull();
  });

  test("a name another agent of the orchestrator has, an unknown agent and the same name", async () => {
    const harness = makeSignalsHarness();
    new AppendService(harness.ctx).append(
      {
        type: "AgentAdopted",
        agentId: "ag-2",
        orchestratorId: ORCH_ID,
        name: "second",
        terminalId: "t-two",
        startsAs: "working",
      },
      "test",
    );
    const rename = async (target: string, name: string) => {
      const result = await harness.call("agents.rename", { target, name }, null);
      return result.ok ? "ok" : result.error.code;
    };

    expect(
      await Promise.all([
        rename("lane", "second"),
        rename("ghost", "x"),
        rename("lane", "lane"),
      ]),
    ).toEqual(["conflict", "not_found", "ok"]);
    expect(new AgentRepository(harness.ctx).byId(AGENT_ID)?.name).toBe("lane");
  });
});

describe("rename an orchestrator", () => {
  test("with --orchestrator the first operand is an orchestrator; its id stays and its version moves", async () => {
    const harness = makeSignalsHarness();
    const projections = new ProjectionsRepository(harness.ctx);
    const before = projections.orchestratorById(ORCH_ID);

    const renamed = await harness.call(
      "agents.rename",
      { target: "billing", name: "main", orchestrator: true },
      null,
    );

    expect(renamed).toEqual({
      ok: true,
      value: { kind: "orchestrator", id: ORCH_ID, name: "main", previous: "billing" },
    });
    expect(projections.orchestratorByName("main")).toMatchObject({
      id: ORCH_ID,
      version: (before?.version ?? 0) + 1,
    });
    expect(projections.orchestratorByName("billing")).toBeNull();
  });

  test("a taken name and an unknown orchestrator are refused; an agent's name is not an orchestrator's", async () => {
    const harness = makeSignalsHarness();
    new AppendService(harness.ctx).append(
      {
        type: "OrchestratorRegistered",
        orchestratorId: "or-2",
        name: "other",
        terminalId: "t-orch2",
      },
      "test",
    );
    const rename = async (target: string, name: string) => {
      const result = await harness.call(
        "agents.rename",
        { target, name, orchestrator: true },
        null,
      );
      return result.ok ? "ok" : result.error.code;
    };

    expect(
      await Promise.all([
        rename("billing", "other"),
        rename("nobody", "x"),
        rename("lane", "x"),
      ]),
    ).toEqual(["conflict", "not_found", "not_found"]);
  });
});

test("an agent can take the name a released agent had", async () => {
  const harness = makeSignalsHarness();
  const adopt = {
    type: "AgentAdopted" as const,
    orchestratorId: ORCH_ID,
    startsAs: "working" as const,
  };
  const appender = new AppendService(harness.ctx);
  appender.append(
    { ...adopt, agentId: "ag-2", name: "second", terminalId: "t-two" },
    "test",
  );
  appender.append({ type: "AgentReleased", agentId: "ag-2" }, "test");

  const renamed = await harness.call(
    "agents.rename",
    { target: "lane", name: "second" },
    null,
  );

  expect(renamed).toMatchObject({ ok: true, value: { name: "second" } });
  const agents = new AgentRepository(harness.ctx);
  expect(agents.byName(ORCH_ID, "second")?.id).toBe(AGENT_ID);
  expect(agents.byId("ag-2")?.name).toBe("second");
});
