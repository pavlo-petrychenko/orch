import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";
import { makeEventsHarness } from "@/testing/fixtures/events.fixture.ts";
import { uiCall } from "@/testing/fixtures/ui.fixture.ts";

import { UiResolveOperation } from "./uiResolve.operation.ts";

test("ui resolve is a CLI command that reaches the daemon over rpc", () => {
  const [descriptor] = createRegistry([UiResolveOperation], []).operations;

  expect(descriptor?.name).toBe("ui.resolve");
  expect(descriptor?.cli?.path).toEqual(["ui", "resolve"]);
  expect(descriptor?.surfaces).toEqual(["cli", "rpc"]);
});

test("The user closes any event, with a reason", async () => {
  const harness = makeEventsHarness();
  const id = await harness.raise();

  const out = await uiCall(harness, "ui.resolve", [id, "done", "by", "hand"]);

  expect(out).toMatchObject({
    ok: true,
    verb: "resolve",
    value: { id, state: "resolved", by: "person" },
  });
});
