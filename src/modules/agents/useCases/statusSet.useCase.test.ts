import { expect, test } from "bun:test";

import {
  AGENT_TERMINAL,
  makeSignalsHarness,
} from "@/testing/fixtures/signals.fixture.ts";

test("status_set records the declaration for the turn end; a background with no until gets its default at the Stop", async () => {
  const harness = makeSignalsHarness();
  const now = harness.clock.nowMs();

  const background = await harness.call(
    "agents.status_set",
    { state: "background", note: "subagents run" },
    AGENT_TERMINAL,
  );
  const until = await harness.call(
    "agents.status_set",
    { state: "background", until: "5m", note: "" },
    AGENT_TERMINAL,
  );

  expect(background).toEqual({
    ok: true,
    value: {
      agent: "lane",
      state: "background",
      until: null,
      note: "subagents run",
      appliesAt: "turn end",
    },
  });
  expect(until).toMatchObject({ ok: true, value: { until: now + 5 * 60_000 } });
  expect(harness.agentState()).toBe("working");
});

test("status_set from a terminal that is no agent is forbidden; a bad until is invalid", async () => {
  const harness = makeSignalsHarness();

  const stranger = await harness.call(
    "agents.status_set",
    { state: "done", note: "" },
    "t-x",
  );
  const bad = await harness.call(
    "agents.status_set",
    { state: "background", until: "soon", note: "" },
    AGENT_TERMINAL,
  );

  expect(stranger).toMatchObject({ ok: false, error: { code: "forbidden" } });
  expect(bad).toMatchObject({ ok: false, error: { code: "invalid_input" } });
});
