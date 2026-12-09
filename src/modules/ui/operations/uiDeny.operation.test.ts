import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";
import { makeEventsHarness } from "@/testing/fixtures/events.fixture.ts";
import { raisePermission, uiCall } from "@/testing/fixtures/ui.fixture.ts";

import { UiDenyOperation } from "./uiDeny.operation.ts";

test("ui deny is a CLI command that reaches the daemon over rpc", () => {
  const [descriptor] = createRegistry([UiDenyOperation], []).operations;

  expect(descriptor?.name).toBe("ui.deny");
  expect(descriptor?.cli?.path).toEqual(["ui", "deny"]);
  expect(descriptor?.surfaces).toEqual(["cli", "rpc"]);
});

test("deny answers the permission with the reason", async () => {
  const harness = makeEventsHarness();
  const id = raisePermission(harness);

  const out = await uiCall(harness, "ui.deny", [id, "not", "now"]);

  expect(out).toMatchObject({ ok: true, verb: "deny" });
  expect(harness.events.byId(id)?.answer).toMatchObject({
    action: "deny",
    text: "not now",
  });
});
