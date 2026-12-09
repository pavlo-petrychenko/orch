import { expect, test } from "bun:test";

import {
  AGENT_TERMINAL,
  makeSignalsHarness,
} from "@/testing/fixtures/signals.fixture.ts";

test("expect waits outside; at the deadline the orchestrator hears what did not arrive", async () => {
  const harness = makeSignalsHarness();

  const set = await harness.call(
    "agents.expect",
    { what: "CI on #12", by: "20m" },
    AGENT_TERMINAL,
  );
  await harness.hook("Stop", {});
  const quiet = harness.wakes();
  harness.clock.advanceMs(20 * 60_000);
  await harness.hook("SubagentStop", {});

  expect(set).toMatchObject({ ok: true, value: { agent: "lane", what: "CI on #12" } });
  expect(harness.agentState()).toBe("turn_ended");
  expect(quiet).toEqual([]);
  expect(harness.wakes()).toEqual([
    'waiting_external | agent lane: "CI on #12" expected by 2023-11-14T22:33Z did not arrive',
  ]);
});

test("by must be in the future and within agents.expect_max_h", async () => {
  const harness = makeSignalsHarness();

  const past = await harness.call(
    "agents.expect",
    { what: "x", by: "2020-01-01T00:00:00Z" },
    AGENT_TERMINAL,
  );
  const far = await harness.call(
    "agents.expect",
    { what: "x", by: "25h" },
    AGENT_TERMINAL,
  );
  const garbled = await harness.call(
    "agents.expect",
    { what: "x", by: "later" },
    AGENT_TERMINAL,
  );
  const stranger = await harness.call("agents.expect", { what: "x", by: "1h" }, "t-x");

  expect(
    [past, far, garbled, stranger].map((result) =>
      result.ok ? "ok" : result.error.code,
    ),
  ).toEqual(["invalid_input", "invalid_input", "invalid_input", "forbidden"]);
});
