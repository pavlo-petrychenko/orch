import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";
import { makeEventsHarness } from "@/testing/fixtures/events.fixture.ts";
import { uiCall } from "@/testing/fixtures/ui.fixture.ts";

import { UiSnoozeOperation } from "./uiSnooze.operation.ts";

test("ui snooze is a CLI command that reaches the daemon over rpc", () => {
  const [descriptor] = createRegistry([UiSnoozeOperation], []).operations;

  expect(descriptor?.name).toBe("ui.snooze");
  expect(descriptor?.cli?.path).toEqual(["ui", "snooze"]);
  expect(descriptor?.surfaces).toEqual(["cli", "rpc"]);
});

test("snooze takes a duration like the plain command", async () => {
  const harness = makeEventsHarness();
  const id = await harness.raise();

  const out = await uiCall(harness, "ui.snooze", [id, "1h"]);

  expect(out).toMatchObject({
    ok: true,
    verb: "snooze",
    value: { id, state: "snoozed" },
  });
});
