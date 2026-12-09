import { describe, expect, test } from "bun:test";

import { AppendService } from "@/modules/journal/index.ts";
import { makeJournalHarness, T0 } from "@/testing/fixtures/journal.fixture.ts";

import { TimerFiringService } from "./timerFiring.service.ts";

function setup() {
  const harness = makeJournalHarness();
  const appender = new AppendService(harness.ctx);
  const firing = new TimerFiringService(harness.ctx);
  const firedEvents = () =>
    harness.database.query<{ type: string; source: string }>(
      "SELECT type, source FROM events WHERE source LIKE 'timer:%' ORDER BY seq",
      [],
    );
  return { ...harness, appender, firing, firedEvents };
}

describe("TimerFiringService", () => {
  test("a due wake_me timer appends its event once and logs that it fired", () => {
    const { appender, firing, clock, logger, firedEvents } = setup();
    appender.append(
      { type: "WakeMeRequested", orchestratorId: null, reason: "test", dueAt: T0 + 3000 },
      "cli",
    );

    expect(firing.fireDue()).toBe(0);
    clock.advanceMs(4000);
    expect(firing.fireDue()).toBe(1);
    expect(firing.fireDue()).toBe(0);

    expect(firedEvents()).toEqual([{ type: "WakeMeFired", source: "timer:tm-1-0" }]);
    expect(logger.entries.map((entry) => entry.message)).toContain(
      'timer tm-1-0 (wake_me "test") fired, 1s late',
    );
    expect(firing.nextDueAt()).toBeNull();
  });

  test("a timer whose entity moved on is marked fired and does nothing", () => {
    const { appender, firing, clock, firedEvents, database } = setup();
    appender.append(
      {
        type: "OrchestratorRegistered",
        orchestratorId: "o1",
        name: "billing",
        terminalId: null,
      },
      "t",
    );
    appender.append(
      {
        type: "WakeRaised",
        orchestratorId: "o1",
        entity: "agent:a",
        entityVersion: 1,
        reason: "r",
        body: "",
      },
      "t",
    );
    appender.append({ type: "WakesAcked", wakeIds: ["wk-2"] }, "t");
    clock.advanceMs(10_000);

    expect(firing.fireDue()).toBe(0);
    expect(firedEvents()).toEqual([]);
    expect(
      database.query("SELECT count(*) AS n FROM timers WHERE fired_at IS NULL", []),
    ).toEqual([{ n: 0 }]);
  });

  test("an unreadable payload is dropped; a failing append is logged and dropped", () => {
    const { firing, clock, database, logger } = setup();
    const insert =
      "INSERT INTO timers (id, due_at, kind, entity, entity_version, payload) VALUES (?, ?, 'wake_me', 'wakeme:1', 0, ?)";
    database.run(insert, ["bad", T0, "not json"]);
    database.run(insert, [
      "boom",
      T0,
      '{"type":"WakeMeFired","orchestratorId":null,"reason":"r","requestSeq":1}',
    ]);
    database.exec("DROP TABLE events");
    clock.advanceMs(1);

    expect(firing.catchUp("boot")).toBe(0);
    expect(
      logger.entries
        .filter((entry) => entry.level === "error")
        .map((entry) => entry.message),
    ).toEqual([
      expect.stringContaining('timer boom (wake_me "r") failed and is dropped'),
    ]);
    expect(logger.entries.at(-1)?.message).toBe(
      "timer catch-up (boot): 0 overdue timer(s) fired",
    );
  });

  test("as a ticker it fires what is due", async () => {
    const { appender, firing, clock, firedEvents } = setup();
    appender.append(
      { type: "WakeMeRequested", orchestratorId: null, reason: "x", dueAt: T0 },
      "cli",
    );
    clock.advanceMs(1);

    await firing.tick();

    expect(firedEvents()).toHaveLength(1);
  });
});
