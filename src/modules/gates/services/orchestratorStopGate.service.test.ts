import { expect, test } from "bun:test";

import { WakesService } from "@/modules/wakes/index.ts";
import { makeSignalsHarness, ORCH_ID } from "@/testing/fixtures/signals.fixture.ts";

import { OrchestratorStopGateService } from "./orchestratorStopGate.service.ts";

test("3 blocks per row of the same wakes; a new wake or a fresh Stop starts a new row", () => {
  const harness = makeSignalsHarness();
  const gate = new OrchestratorStopGateService(harness.ctx);
  const wakes = new WakesService(harness.ctx);

  const none = gate.decide(ORCH_ID, false);
  wakes.raise(ORCH_ID, "e:1", 1, "first");
  const row = [false, true, true, true].map((active) => gate.decide(ORCH_ID, active));
  wakes.raise(ORCH_ID, "e:2", 1, "second");
  const newWake = gate.decide(ORCH_ID, true);
  const fresh = gate.decide(ORCH_ID, false);

  expect(none).toBeNull();
  expect(row.map((reason) => reason !== null)).toEqual([true, true, true, false]);
  expect(row[0]).toContain("first");
  expect(newWake).toContain("second");
  expect(fresh).not.toBeNull();
});
