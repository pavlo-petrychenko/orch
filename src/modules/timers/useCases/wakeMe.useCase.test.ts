import { describe, expect, test } from "bun:test";

import { AppendService } from "@/modules/journal/index.ts";
import {
  makeJournalHarness,
  T0,
  configFrom,
} from "@/testing/fixtures/journal.fixture.ts";

import { WakeMeUseCase } from "./wakeMe.useCase.ts";

function setup(terminalId: string | null = null) {
  const harness = makeJournalHarness(configFrom({}), {}, { scope: "agent", terminalId });
  new AppendService(harness.ctx).append(
    {
      type: "OrchestratorRegistered",
      orchestratorId: "o1",
      name: "billing",
      terminalId: "t1",
    },
    "t",
  );
  return { ...harness, useCase: new WakeMeUseCase(harness.ctx) };
}

describe("WakeMeUseCase", () => {
  test("schedules a durable timer for the caller's own orchestrator", async () => {
    const { useCase, database } = setup("t1");

    const result = await useCase.execute({ in: "10m", reason: "check CI" });

    expect(result).toEqual({
      ok: true,
      value: {
        timerId: "tm-2-0",
        dueAt: T0 + 600_000,
        inMs: 600_000,
        orchestrator: "billing",
      },
    });
    expect(database.query("SELECT source FROM events WHERE seq = 2", [])).toEqual([
      { source: "agent:wake_me" },
    ]);
  });

  test("an `at` in the past fires now; a named orchestrator wins; no caller terminal is log only", async () => {
    const { useCase } = setup();

    const past = await useCase.execute({
      at: "2000-01-01T00:00:00Z",
      reason: "r",
      orchestrator: "billing",
    });
    const plain = await useCase.execute({ in: "1s", reason: "r" });

    expect(past.ok ? [past.value.inMs, past.value.orchestrator] : []).toEqual([
      0,
      "billing",
    ]);
    expect(plain.ok ? plain.value.orchestrator : "").toBeNull();
  });

  test("refuses a bad duration, a bad time, an unknown name and anything past expect_max_h", async () => {
    const { useCase } = setup();

    const results = await Promise.all([
      useCase.execute({ in: "soon", reason: "r" }),
      useCase.execute({ at: "tomorrow", reason: "r" }),
      useCase.execute({ in: "1s", reason: "r", orchestrator: "nope" }),
      useCase.execute({ in: "25h", reason: "r" }),
    ]);

    expect(results.map((result) => (result.ok ? "ok" : result.error.code))).toEqual([
      "invalid_input",
      "invalid_input",
      "not_found",
      "invalid_input",
    ]);
  });
});
