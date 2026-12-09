import { describe, expect, test } from "bun:test";

import { AppendService } from "@/modules/journal/services/append.service.ts";
import { makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";

import { ProjectionsRepository } from "./projections.repository.ts";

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
      entityVersion: 3,
      reason: "done",
      body: "x",
    },
    "t",
  );
  appender.append({ type: "TerminalAtRest", terminalId: "t1" }, "t");
  return { ...harness, projections: new ProjectionsRepository(harness.ctx) };
}

describe("ProjectionsRepository", () => {
  test("finds orchestrators by id, name and terminal", () => {
    const { projections } = seeded();

    expect(projections.orchestratorById("o1")?.name).toBe("billing");
    expect(projections.orchestratorByName("billing")?.id).toBe("o1");
    expect(projections.orchestratorByTerminal("t1")?.id).toBe("o1");
    expect(projections.orchestratorByName("nope")).toBeNull();
  });

  test("reads wakes, chains and terminal rest", () => {
    const { projections } = seeded();

    expect(projections.wakesByIds(["wk-2", "wk-9"]).map((wake) => wake.id)).toEqual([
      "wk-2",
    ]);
    expect(projections.wakesByIds([])).toEqual([]);
    expect(projections.wakeByEntity("agent:a", 3)?.id).toBe("wk-2");
    expect(projections.wakeByEntity("agent:a", 4)).toBeNull();
    expect(projections.countOpenWakes()).toBe(1);
    expect(projections.chain("o1")).toBeNull();
    expect(projections.terminalRest("t1")).toMatchObject({
      state: "at_rest",
      version: 1,
    });
    expect(projections.terminalRest("t9")).toBeNull();
  });

  test("isCurrent decides whether a timer still applies", () => {
    const { projections } = seeded();

    expect([
      projections.isCurrent("wake:wk-2", 1),
      projections.isCurrent("wake:wk-2", 0),
      projections.isCurrent("orch:o1", 1),
      projections.isCurrent("chain:o1", 0),
      projections.isCurrent("terminal:t1", 1),
      projections.isCurrent("agent:a", 1),
      projections.isCurrent("wakeme:7", 0),
      projections.isCurrent("bogus:1", 1),
    ]).toEqual([true, false, true, true, true, false, true, false]);
  });
});
