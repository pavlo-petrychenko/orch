import { Service } from "@/core/base/service.base.ts";
import { formatDurationMs } from "@/core/utils/duration.utils.ts";
import {
  CLOCK_JUMP_MS,
  MIN_SLEEP_MS,
  MS_PER_SECOND,
} from "@/modules/timers/constants/timers.constants.ts";
import type { Ticker } from "@/modules/timers/types/timers.typedefs.ts";

/** The daemon's one loop: run every ticker, then sleep until the earliest is due,
 * never longer than `timers.tick_s`. A wake that comes much later than planned is a
 * clock jump; the tick after it fires everything overdue, which is the catch-up. */
export class TimerLoopService extends Service {
  private controller: AbortController | null = null;
  private running: Promise<void> | null = null;
  private finish: () => void = () => undefined;
  private napping: AbortController | null = null;

  start(tickers: readonly Ticker[]): void {
    if (this.running !== null) return;
    const controller = new AbortController();
    this.controller = controller;
    this.running = new Promise((resolve) => {
      this.finish = resolve;
    });
    void this.step(tickers, controller.signal, this.gateways.clock.nowMs());
  }

  /** Ends the current sleep early: something new may be due sooner. */
  nudge(): void {
    this.napping?.abort();
  }

  async stop(): Promise<void> {
    this.controller?.abort();
    await this.running;
    this.running = null;
    this.controller = null;
  }

  /** Runs the tickers one after another, in order; one that throws is logged and the
   * rest still run. */
  tickAll(tickers: readonly Ticker[]): Promise<void> {
    return tickers.reduce(
      (previous, ticker) => previous.then(() => this.tickOne(ticker)),
      Promise.resolve(),
    );
  }

  delayMs(tickers: readonly Ticker[], now: number): number {
    const capMs = this.config.timers.tickS * MS_PER_SECOND;
    const dues = tickers.flatMap((ticker) => ticker.nextDueAt() ?? []);
    const earliest = Math.min(now + capMs, ...dues);
    return Math.max(MIN_SLEEP_MS, Math.min(capMs, earliest - now));
  }

  private async tickOne(ticker: Ticker): Promise<void> {
    try {
      await ticker.tick();
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.gateways.logger.error(`loop: ${ticker.name} failed: ${reason}`);
    }
  }

  /** One pass: tick, then sleep. Each pass schedules the next, so no promise chain
   * grows while the daemon runs. */
  private async step(
    tickers: readonly Ticker[],
    signal: AbortSignal,
    expectedAt: number,
  ): Promise<void> {
    const { clock, logger } = this.gateways;
    const drift = clock.nowMs() - expectedAt;
    if (Math.abs(drift) > CLOCK_JUMP_MS) {
      logger.warn(
        `clock jumped ${drift > 0 ? "ahead" : "back"} ${formatDurationMs(Math.abs(drift))}; catching up overdue timers`,
      );
    }
    await this.tickAll(tickers);
    const delay = this.delayMs(tickers, clock.nowMs());
    const nextExpectedAt = clock.nowMs() + delay;
    const napping = new AbortController();
    this.napping = napping;
    await clock.sleepMs(delay, AbortSignal.any([signal, napping.signal]));
    this.napping = null;
    if (signal.aborted) {
      this.finish();
      return;
    }
    void this.step(tickers, signal, nextExpectedAt);
  }
}
