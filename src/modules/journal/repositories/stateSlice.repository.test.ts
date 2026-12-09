import { expect, test } from "bun:test";

import { AppendService } from "@/modules/journal/services/append.service.ts";
import { makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";

import { StateSliceRepository } from "./stateSlice.repository.ts";

function seeded() {
  const harness = makeJournalHarness();
  const appender = new AppendService(harness.ctx);
  appender.append(
    {
      type: "OrchestratorRegistered",
      orchestratorId: "o1",
      name: "billing",
      terminalId: "t1",
    },
    "t",
  );
  appender.append(
    {
      type: "WakeRaised",
      orchestratorId: "o1",
      entity: "agent:a",
      entityVersion: 1,
      reason: "done",
      body: "x",
    },
    "t",
  );
  appender.append({ type: "TerminalBusy", terminalId: "t1" }, "t");
  return { ...harness, slices: new StateSliceRepository(harness.ctx) };
}

test("a slice holds what the event can touch: its orchestrator with chain and open wakes", () => {
  const { slices } = seeded();

  const acked = slices.load({ type: "WakesAcked", wakeIds: ["wk-2"] });
  const raised = slices.load({
    type: "WakeRaised",
    orchestratorId: "o1",
    entity: "agent:a",
    entityVersion: 1,
    reason: "r",
    body: "",
  });
  const fired = slices.load({
    type: "WakeMeFired",
    orchestratorId: null,
    reason: "r",
    requestSeq: 9,
  });
  const terminal = slices.load({ type: "TerminalAtRest", terminalId: "t1" });

  expect([...acked.orchestrators.keys()]).toEqual(["o1"]);
  expect([...raised.wakes.keys()]).toEqual(["wk-2"]);
  expect(fired.orchestrators.size).toBe(0);
  expect(terminal.terminals.get("t1")?.state).toBe("busy");
  expect(
    slices.load({ type: "WakeMeRequested", orchestratorId: "o1", reason: "r", dueAt: 1 })
      .wakes.size,
  ).toBe(0);
});

test("clear empties every projection", () => {
  const { slices, database } = seeded();

  slices.clear();

  expect(
    database.query(
      "SELECT (SELECT count(*) FROM orchestrators) + (SELECT count(*) FROM wakes) + (SELECT count(*) FROM terminal_rest) AS n",
      [],
    ),
  ).toEqual([{ n: 0 }]);
});
