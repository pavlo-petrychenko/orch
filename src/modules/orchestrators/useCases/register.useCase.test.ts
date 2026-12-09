import { expect, test } from "bun:test";

import type { JsonRecord } from "@/core/types/json.typedefs.ts";
import { ProjectionsRepository } from "@/modules/journal/index.ts";
import {
  AGENT_TERMINAL,
  makeSignalsHarness,
  ORCH_ID,
  ORCH_TERMINAL,
} from "@/testing/fixtures/signals.fixture.ts";

test("register labels the caller's terminal; the same name again keeps its id in a new terminal", async () => {
  const harness = makeSignalsHarness();
  harness.herdrCore.setStatus("t-new", "done");
  harness.herdrCore.setStatus("t-other", "done");

  const fresh = await harness.call("orchestrators.register", { name: "acme" }, "t-new");
  const again = await harness.call(
    "orchestrators.register",
    { name: "billing" },
    "t-other",
  );
  const stop = await harness.hook("Stop", {}, "t-other");

  expect(fresh).toMatchObject({
    ok: true,
    value: { name: "acme", terminal: "t-new", again: false },
  });
  expect(again).toEqual({
    ok: true,
    value: { orchestratorId: ORCH_ID, name: "billing", terminal: "t-other", again: true },
  });
  expect(harness.herdrCore.labelled.at(-1)).toEqual({
    terminalId: "t-other",
    labels: { "orch.orchestrator": ORCH_ID },
  });
  expect(
    new ProjectionsRepository(harness.ctx).orchestratorById(ORCH_ID)?.terminalId,
  ).toBe("t-other");
  expect(stop).toBeNull();
});

test("no terminal, an agent's terminal, another orchestrator's terminal or a missing one are refused", async () => {
  const harness = makeSignalsHarness();
  const code = async (input: JsonRecord, terminal: string | null) => {
    const result = await harness.call("orchestrators.register", input, terminal);
    return result.ok ? "ok" : result.error.code;
  };

  expect([
    await code({}, null),
    await code({}, AGENT_TERMINAL),
    await code({ name: "other" }, ORCH_TERMINAL),
    await code({ name: "x" }, "t-gone"),
  ]).toEqual(["invalid_input", "conflict", "conflict", "not_found"]);
});
