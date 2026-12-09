import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";
import { makeEventsHarness } from "@/testing/fixtures/events.fixture.ts";
import { uiCall } from "@/testing/fixtures/ui.fixture.ts";

import { UiAskOperation } from "./uiAsk.operation.ts";

test("ui ask is a CLI command that reaches the daemon over rpc", () => {
  const [descriptor] = createRegistry([UiAskOperation], []).operations;

  expect(descriptor?.name).toBe("ui.ask");
  expect(descriptor?.cli?.path).toEqual(["ui", "ask"]);
  expect(descriptor?.surfaces).toEqual(["cli", "rpc"]);
});

test("asking adds to the thread and leaves the event open", async () => {
  const harness = makeEventsHarness();
  const id = await harness.raise();

  const out = await uiCall(harness, "ui.ask", [id, "why", "not", "B?"]);

  expect(out).toMatchObject({ ok: true, verb: "ask" });
  expect(harness.events.byId(id)?.asks.map((ask) => ask.text)).toEqual(["why not B?"]);
  expect(harness.events.byId(id)?.state).toBe("open");
});
