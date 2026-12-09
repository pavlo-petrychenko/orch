import { describe, expect, test } from "bun:test";

import type { Ticker } from "@/modules/timers/types/timers.typedefs.ts";
import { configFrom, makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";

import { TimerLoopService } from "./timerLoop.service.ts";

function ticker(
  name: string,
  nextDueAt: () => number | null,
  onTick: () => void = () => undefined,
): Ticker {
  return {
    name,
    tick: () => {
      onTick();
      return Promise.resolve();
    },
    nextDueAt,
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("TimerLoopService", () => {
  test("sleeps until the earliest ticker is due, capped at the tick", () => {
    const { ctx } = makeJournalHarness(configFrom({ timers: { tick_s: 5 } }));
    const loop = new TimerLoopService(ctx);

    expect(loop.delayMs([ticker("a", () => 1300), ticker("b", () => null)], 1000)).toBe(
      300,
    );
    expect(loop.delayMs([ticker("a", () => null)], 1000)).toBe(5000);
    expect(loop.delayMs([ticker("a", () => 0)], 1000)).toBe(10);
  });

  test("runs every ticker each pass, survives one that throws, and stops cleanly", async () => {
    const { ctx, clock, logger } = makeJournalHarness();
    const loop = new TimerLoopService(ctx);
    let ticks = 0;
    const failing: Ticker = {
      name: "bad",
      tick: () => Promise.reject(new Error("boom")),
      nextDueAt: () => null,
    };

    loop.start([
      failing,
      ticker(
        "good",
        () => null,
        () => (ticks += 1),
      ),
    ]);
    loop.start([]);
    await flush();
    clock.advanceMs(5000);
    await flush();

    expect(ticks).toBe(2);
    expect(logger.entries.filter((entry) => entry.level === "error")).toHaveLength(2);
    await loop.stop();
    expect(clock.sleeping()).toBe(0);
  });

  test("a nudge ends the sleep at once, so a timer added meanwhile is not slept through", async () => {
    const { ctx } = makeJournalHarness();
    const loop = new TimerLoopService(ctx);
    let ticks = 0;

    loop.nudge();
    loop.start([
      ticker(
        "t",
        () => null,
        () => (ticks += 1),
      ),
    ]);
    await flush();
    loop.nudge();
    await flush();
    await loop.stop();

    expect(ticks).toBe(2);
  });

  test("a wake far later than planned is logged as a clock jump", async () => {
    const { ctx, clock, logger } = makeJournalHarness();
    const loop = new TimerLoopService(ctx);

    loop.start([ticker("t", () => null)]);
    await flush();
    clock.advanceMs(3_600_000);
    await flush();
    await loop.stop();

    expect(logger.entries.map((entry) => entry.message)).toContain(
      "clock jumped ahead 59m 55s; catching up overdue timers",
    );
  });
});
