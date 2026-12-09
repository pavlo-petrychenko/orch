import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";
import { makeEventsHarness } from "@/testing/fixtures/events.fixture.ts";
import { raisePermission, uiCall } from "@/testing/fixtures/ui.fixture.ts";

import { UiAllowOperation } from "./uiAllow.operation.ts";

test("ui allow is a CLI command that reaches the daemon over rpc", () => {
  const [descriptor] = createRegistry([UiAllowOperation], []).operations;

  expect(descriptor?.name).toBe("ui.allow");
  expect(descriptor?.cli?.path).toEqual(["ui", "allow"]);
  expect(descriptor?.surfaces).toEqual(["cli", "rpc"]);
});

test("allow --always answers the permission", async () => {
  const harness = makeEventsHarness();
  const id = raisePermission(harness);

  const out = await uiCall(harness, "ui.allow", [id, "--always"]);

  expect(out).toMatchObject({
    ok: true,
    verb: "allow",
    value: { id, state: "answered" },
  });
  expect(harness.events.byId(id)?.answer).toMatchObject({ action: "allow_always" });
});
