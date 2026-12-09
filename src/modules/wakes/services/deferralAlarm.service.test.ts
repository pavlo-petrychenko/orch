import { describe, expect, test } from "bun:test";

import { AppendService } from "@/modules/journal/index.ts";
import type { OutboxRow } from "@/modules/outbox/index.ts";
import { makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";

import { DeferralAlarmService } from "./deferralAlarm.service.ts";

const MINUTE = 60_000;

function row(id: string, target: string): OutboxRow {
  return { id, channel: "wake", target, payload: {}, attempts: 0, nextAt: 0 };
}

function rig() {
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
  return { ...harness, alarm: new DeferralAlarmService(harness.ctx) };
}

const warnings = (entries: readonly { level: string; message: string }[]) =>
  entries.filter((entry) => entry.level === "warn");

describe("DeferralAlarmService", () => {
  test("a row is deferred by one tick, and nothing is said before 10 minutes", () => {
    const { alarm, clock, logger } = rig();

    const outcome = alarm.defer([row("r1", "o1")], "busy");
    const tickMs = clock.nowMs() + 5000;
    clock.advanceMs(9 * MINUTE);
    alarm.defer([row("r1", "o1")], "busy");

    expect(outcome).toEqual({ kind: "defer", untilMs: tickMs });
    expect(warnings(logger.entries)).toEqual([]);
  });

  test("after 10 minutes it warns with the reason, and only once per row", () => {
    const { alarm, clock, logger } = rig();

    alarm.defer([row("r1", "o1")], "terminal t1 is in a turn");
    clock.advanceMs(10 * MINUTE);
    alarm.defer([row("r1", "o1")], "terminal t1 is in a turn");
    clock.advanceMs(MINUTE);
    alarm.defer([row("r1", "o1")], "terminal t1 is in a turn");
    alarm.defer([row("r2", "o1")], "terminal t1 is in a turn");

    expect(warnings(logger.entries).map((entry) => entry.message)).toEqual([
      "outbox r1 (wake): cannot deliver to billing for 10 min: terminal t1 is in a turn",
    ]);
  });

  test("a row to an orchestrator raises no wake: it would wait behind the stuck one", () => {
    const { alarm, clock, database } = rig();

    alarm.defer([row("r1", "o1")], "busy");
    clock.advanceMs(11 * MINUTE);
    alarm.defer([row("r1", "o1")], "busy");

    expect(
      database.query("SELECT seq FROM events WHERE type = 'WakeRaised'", []),
    ).toEqual([]);
  });
});
