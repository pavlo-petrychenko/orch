import { expect, test } from "bun:test";

import { AppendService } from "@/modules/journal/index.ts";
import {
  AGENT_ID,
  makeSignalsHarness,
  ORCH_ID,
} from "@/testing/fixtures/signals.fixture.ts";

import { AgentLookupService } from "./agentLookup.service.ts";

function twoOrchestrators() {
  const harness = makeSignalsHarness();
  const appender = new AppendService(harness.ctx);
  appender.append(
    {
      type: "OrchestratorRegistered",
      orchestratorId: "or-2",
      name: "other",
      terminalId: "t-orch2",
    },
    "test",
  );
  appender.append(
    {
      type: "AgentAdopted",
      agentId: "ag-2",
      orchestratorId: "or-2",
      name: "lane",
      terminalId: "t-agent2",
      startsAs: "working",
    },
    "test",
  );
  return new AgentLookupService(harness.ctx);
}

test("an id finds its agent, a name finds the one live agent with it", () => {
  const lookup = twoOrchestrators();

  expect(lookup.find(AGENT_ID, undefined)).toMatchObject({
    ok: true,
    value: { id: AGENT_ID },
  });
  expect(lookup.find("ag-2", undefined)).toMatchObject({
    ok: true,
    value: { id: "ag-2" },
  });
});

test("a name two orchestrators share is a conflict until the orchestrator is named", () => {
  const lookup = twoOrchestrators();

  const ambiguous = lookup.find("lane", undefined);
  const narrowed = lookup.find("lane", "other");
  const wrongOrchestrator = lookup.find("lane", "nobody");

  expect(ambiguous.ok ? "" : ambiguous.error.code).toBe("conflict");
  expect(narrowed).toMatchObject({
    ok: true,
    value: { id: "ag-2", orchestratorId: "or-2" },
  });
  expect(wrongOrchestrator.ok ? "" : wrongOrchestrator.error.code).toBe("not_found");
  expect(ORCH_ID).toBe("or-1");
});

test("a released agent's name finds the live one that took it, or says it is gone", async () => {
  const harness = makeSignalsHarness();
  const appender = new AppendService(harness.ctx);
  const lookup = new AgentLookupService(harness.ctx);
  await harness.call("agents.release", { agent: "lane" }, null);

  const gone = lookup.find("lane", undefined);
  appender.append(
    {
      type: "AgentAdopted",
      agentId: "ag-3",
      orchestratorId: ORCH_ID,
      name: "lane",
      terminalId: "t-new",
      startsAs: "working",
    },
    "test",
  );
  const taken = lookup.find("lane", undefined);

  expect(gone).toMatchObject({
    ok: false,
    error: {
      code: "not_found",
      message: expect.stringContaining("not found (released)"),
    },
  });
  expect(taken).toMatchObject({ ok: true, value: { id: "ag-3" } });
  expect(lookup.find(AGENT_ID, undefined).ok).toBe(false);
});
