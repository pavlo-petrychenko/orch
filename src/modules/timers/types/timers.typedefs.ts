/** One periodic job of the daemon loop. `nextDueAt` lets the loop sleep exactly until
 * the earliest job is due (capped at the tick); null means "nothing scheduled". */
export type Ticker = {
  readonly name: string;
  readonly tick: () => Promise<void>;
  readonly nextDueAt: () => number | null;
};

export type TimerRow = {
  readonly id: string;
  readonly dueAt: number;
  readonly kind: string;
  readonly entity: string;
  readonly entityVersion: number;
  readonly payload: string;
};

export type FireOutcome = "fired" | "stale" | "already_fired" | "invalid" | "failed";
