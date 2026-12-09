/** The one seam onto wall-clock time, so a test controls "now" and waiting through
 * `testing/fakes/clock.fake.ts`. `sleepMs` resolves early when `signal` aborts. */
export type Clock = {
  readonly nowMs: () => number;
  /** How far local time is ahead of UTC at that moment, in ms; the daily digest is at a
   * wall-clock time, so the core needs this one fact about the machine. */
  readonly utcOffsetMs: (atMs: number) => number;
  readonly sleepMs: (ms: number, signal: AbortSignal) => Promise<void>;
};
