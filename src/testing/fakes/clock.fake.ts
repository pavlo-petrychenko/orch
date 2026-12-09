import type { Clock } from "@/gateways/clock/clock.typedefs.ts";

export type ClockFake = Clock & {
  readonly setNowMs: (value: number) => void;
  readonly advanceMs: (deltaMs: number) => void;
  /** Local time is this far ahead of UTC from now on. */
  readonly setUtcOffsetMs: (value: number) => void;
  /** Sleeps that have not ended yet. */
  readonly sleeping: () => number;
};

type Sleeper = { readonly untilMs: number; readonly wake: () => void };

/** A `Clock` a test fully controls. A sleep ends only when the test moves time past
 * it or its signal aborts, so a loop under test never spins on its own. */
export function makeClockFake(initialNowMs = 1_700_000_000_000): ClockFake {
  let nowMs = initialNowMs;
  let offsetMs = 0;
  let sleepers: Sleeper[] = [];
  const wakeDue = (): void => {
    const due = sleepers.filter((sleeper) => sleeper.untilMs <= nowMs);
    sleepers = sleepers.filter((sleeper) => sleeper.untilMs > nowMs);
    for (const sleeper of due) sleeper.wake();
  };
  return {
    nowMs: () => nowMs,
    utcOffsetMs: () => offsetMs,
    setUtcOffsetMs: (value) => {
      offsetMs = value;
    },
    setNowMs: (value) => {
      nowMs = value;
      wakeDue();
    },
    advanceMs: (deltaMs) => {
      nowMs += deltaMs;
      wakeDue();
    },
    sleeping: () => sleepers.length,
    sleepMs: (ms, signal) =>
      new Promise((resolve) => {
        if (signal.aborted) {
          resolve();
          return;
        }
        const sleeper: Sleeper = { untilMs: nowMs + ms, wake: () => resolve() };
        sleepers.push(sleeper);
        signal.addEventListener(
          "abort",
          () => {
            sleepers = sleepers.filter((entry) => entry !== sleeper);
            resolve();
          },
          { once: true },
        );
      }),
  };
}
