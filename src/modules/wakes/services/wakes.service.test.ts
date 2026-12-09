import { describe, expect, test } from "bun:test";

import { AppendService, ProjectionsRepository } from "@/modules/journal/index.ts";
import { makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";

import { WakesService } from "./wakes.service.ts";

function setup() {
  const harness = makeJournalHarness();
  new AppendService(harness.ctx).append(
    {
      type: "OrchestratorRegistered",
      orchestratorId: "o1",
      name: "billing",
      terminalId: "t1",
    },
    "t",
  );
  return {
    ...harness,
    wakes: new WakesService(harness.ctx),
    projections: new ProjectionsRepository(harness.ctx),
  };
}

describe("WakesService", () => {
  test("raise is deduplicated by (entity, version) and needs a known orchestrator", () => {
    const { wakes } = setup();

    expect(wakes.raise("o1", "agent:a", 1, "done")).toEqual({
      wakeId: "wk-2",
      duplicate: false,
    });
    expect(wakes.raise("o1", "agent:a", 1, "done again")).toEqual({
      wakeId: "wk-2",
      duplicate: true,
    });
    expect(wakes.raise("o1", "agent:a", 2, "next turn")).toEqual({
      wakeId: "wk-3",
      duplicate: false,
    });
    expect(wakes.raise("nope", "agent:a", 3, "x")).toBeNull();
  });

  test("pendingFor joins every open wake into one message; none left means null", () => {
    const { wakes } = setup();
    wakes.raise("o1", "agent:a", 1, "a finished", "agent_done");
    wakes.raise("o1", "agent:b", 1, "b failed", "agent_failed");

    expect(wakes.pendingFor("o1")).toEqual({
      wakeIds: ["wk-2", "wk-3"],
      text: 'orch: 2 wakes for billing - [wk-2 agent_done] a finished; [wk-3 agent_failed] b failed. When handled, call orch_wake_ack {"ids":["wk-2","wk-3"]}',
    });
    wakes.ack(["wk-2", "wk-3"], "t");
    expect(wakes.pendingFor("o1")).toBeNull();
    expect(wakes.pendingFor("nope")).toBeNull();
  });

  test("ack reports what it acked and which ids it never issued, and is idempotent", () => {
    const { wakes, database } = setup();
    wakes.raise("o1", "agent:a", 1, "x");

    expect(wakes.ack(["wk-2", "wk-9"], "t")).toEqual({
      acked: ["wk-2"],
      unknown: ["wk-9"],
    });
    expect(wakes.ack(["wk-2"], "t")).toEqual({ acked: [], unknown: [] });
    expect(
      database.query("SELECT count(*) AS n FROM events WHERE type = 'WakesAcked'", []),
    ).toEqual([{ n: 1 }]);
  });

  test("markBusy and markAtRest record the terminal's rest state for the delivery gate", () => {
    const { wakes, projections } = setup();

    wakes.markBusy("t1", "hook:UserPromptSubmit");
    expect(projections.terminalRest("t1")?.state).toBe("busy");
    wakes.markAtRest("t1", "hook:Stop");
    expect(projections.terminalRest("t1")).toMatchObject({
      state: "at_rest",
      version: 2,
    });
  });
});
