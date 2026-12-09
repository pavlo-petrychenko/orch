import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";
import { makeEventsHarness } from "@/testing/fixtures/events.fixture.ts";
import { uiCall } from "@/testing/fixtures/ui.fixture.ts";

import { UiOpenAgentOperation } from "./uiOpenAgent.operation.ts";

test("ui open-agent is a CLI command that reaches the daemon over rpc", () => {
  const [descriptor] = createRegistry([UiOpenAgentOperation], []).operations;

  expect(descriptor?.name).toBe("ui.openAgent");
  expect(descriptor?.cli?.path).toEqual(["ui", "open-agent"]);
  expect(descriptor?.surfaces).toEqual(["cli", "rpc"]);
});

test("an agent is found by name or id; an unknown one is not_found", async () => {
  const harness = makeEventsHarness();
  const byName = await uiCall(harness, "ui.openAgent", ["lane"]);
  const byId = await uiCall(harness, "ui.openAgent", ["ag-1", "or-1"]);
  const missing = await uiCall(harness, "ui.openAgent", ["ghost"]);
  const other = await uiCall(harness, "ui.openAgent", ["lane", "or-9"]);

  expect(byName).toMatchObject({
    ok: true,
    value: { agentId: "ag-1", terminalId: "t-agent" },
  });
  expect(byId).toMatchObject({
    ok: true,
    value: { name: "lane", orchestratorId: "or-1" },
  });
  expect([missing["ok"], other["ok"]]).toEqual([false, false]);
  expect(Object(missing["error"])["code"]).toBe("not_found");
});
