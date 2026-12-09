import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";
import { makePlansHarness } from "@/testing/fixtures/plans.fixture.ts";
import { AGENT_TERMINAL } from "@/testing/fixtures/signals.fixture.ts";

import { PlansSyncOperation } from "./plansSync.operation.ts";

test("plans sync is a CLI command and an rpc call, and has no MCP tool", () => {
  const [descriptor] = createRegistry([PlansSyncOperation], []).operations;

  expect(descriptor?.name).toBe("plans.sync");
  expect(descriptor?.cli?.path).toEqual(["plans", "sync"]);
  expect(descriptor?.surfaces).toEqual(["cli", "rpc"]);
});

test("a sync from the CLI finds the plan the log never announced, once", async () => {
  const h = await makePlansHarness();
  h.review({ version: 1 });

  const first = await h.call("plans.sync", {}, null);
  const second = await h.call("plans.sync", {}, null);

  expect(first).toMatchObject({
    ok: true,
    value: { dryRun: false, rows: [{ action: "open" }] },
  });
  expect(second).toMatchObject({ ok: true, value: { rows: [] } });
  expect(h.open()).toHaveLength(1);
});

test("a dry run through the CLI changes nothing", async () => {
  const h = await makePlansHarness();
  h.review({ version: 1 });

  const dry = await h.call("plans.sync", { dryRun: true }, AGENT_TERMINAL);

  expect(dry).toMatchObject({
    ok: true,
    value: { dryRun: true, rows: [{ action: "open" }] },
  });
  expect(h.open()).toEqual([]);
});
