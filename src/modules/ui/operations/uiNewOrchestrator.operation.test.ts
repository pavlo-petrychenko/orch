import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";
import { makeEventsHarness } from "@/testing/fixtures/events.fixture.ts";
import { uiCall } from "@/testing/fixtures/ui.fixture.ts";

import { UiNewOrchestratorOperation } from "./uiNewOrchestrator.operation.ts";

test("ui new-orchestrator is a CLI command that reaches the daemon over rpc", () => {
  const [descriptor] = createRegistry([UiNewOrchestratorOperation], []).operations;

  expect(descriptor?.name).toBe("ui.newOrchestrator");
  expect(descriptor?.cli?.path).toEqual(["ui", "new-orchestrator"]);
  expect(descriptor?.surfaces).toEqual(["cli", "rpc"]);
});

test("a name that is not lower-case is refused before anything starts", async () => {
  const harness = makeEventsHarness();
  const out = await uiCall(harness, "ui.newOrchestrator", [
    "Bad Name",
    "--workspace",
    "/w",
  ]);

  expect(out).toMatchObject({ ok: false, verb: "new-orchestrator", value: null });
  expect(Object(out["error"])["code"]).toBe("invalid_input");
});

test("a model other than opus or fable is refused with the words it can take", async () => {
  const harness = makeEventsHarness();
  const out = await uiCall(harness, "ui.newOrchestrator", [
    "t1",
    "--workspace",
    "/w",
    "--model",
    "haiku",
  ]);

  expect(out).toMatchObject({ ok: false, verb: "new-orchestrator", value: null });
  expect(JSON.stringify(out["error"])).toContain("opus or fable");
});
