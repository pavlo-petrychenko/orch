import type { Clock } from "./clock.typedefs.ts";

const MS_PER_MINUTE = 60_000;

export class ClockAdapter implements Clock {
  nowMs(): number {
    return Date.now();
  }

  utcOffsetMs(atMs: number): number {
    return -new Date(atMs).getTimezoneOffset() * MS_PER_MINUTE;
  }

  sleepMs(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve) => {
      if (signal.aborted) {
        resolve();
        return;
      }
      const timer = setTimeout(done, Math.max(0, ms));
      function done(): void {
        clearTimeout(timer);
        signal.removeEventListener("abort", done);
        resolve();
      }
      signal.addEventListener("abort", done, { once: true });
    });
  }
}
