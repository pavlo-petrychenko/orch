import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";
import { makeLifecycleHarness } from "@/testing/fixtures/lifecycle.fixture.ts";

import { UiCloseOperation } from "./uiClose.operation.ts";

test("ui close-orchestrator is a hidden CLI command that reaches the daemon over rpc", () => {
  const [descriptor] = createRegistry([UiCloseOperation], []).operations;

  expect(descriptor?.name).toBe("ui.closeOrchestrator");
  expect(descriptor?.cli?.path).toEqual(["ui", "close-orchestrator"]);
  expect(descriptor?.surfaces).toEqual(["cli", "rpc"]);
});

test("it closes the orchestrator and answers as one JSON envelope", async () => {
  const h = makeLifecycleHarness();
  await h.newOrchestrator();

  const done = await h.call("ui.closeOrchestrator", {
    args: ["t1", "--agents", "close"],
  });
  const refused = await h.call("ui.closeOrchestrator", { args: ["--agents", "kill"] });

  expect(done.ok && done.value).toMatchObject({ ok: true, verb: "close-orchestrator" });
  expect(h.projections.orchestratorByName("t1")?.closedAt).not.toBeNull();
  expect(refused.ok && refused.value).toMatchObject({ ok: false, value: null });
});
