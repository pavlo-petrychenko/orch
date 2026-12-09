import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";
import { makeEventsHarness } from "@/testing/fixtures/events.fixture.ts";
import { uiCall } from "@/testing/fixtures/ui.fixture.ts";

import { UiKeepOperation } from "./uiKeep.operation.ts";

test("ui keep is a CLI command that reaches the daemon over rpc", () => {
  const [descriptor] = createRegistry([UiKeepOperation], []).operations;

  expect(descriptor?.name).toBe("ui.keep");
  expect(descriptor?.cli?.path).toEqual(["ui", "keep"]);
  expect(descriptor?.surfaces).toEqual(["cli", "rpc"]);
});

test("keeping an event that is not stale is refused as data, not as an exit code", async () => {
  const harness = makeEventsHarness();
  const id = await harness.raise();

  const out = await uiCall(harness, "ui.keep", [id]);

  expect(out).toMatchObject({ ok: false, verb: "keep", value: null });
  expect(String(Object(out["error"])["message"])).toContain("stale");
});
