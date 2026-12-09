/** A wall-clock move this much beyond the planned sleep is a jump (the machine slept,
 * or the clock was set); the loop logs it and the next tick catches up. */
export const CLOCK_JUMP_MS = 30_000;

/** Keeps a ticker that is always due from spinning the loop. */
export const MIN_SLEEP_MS = 10;

export const MS_PER_SECOND = 1000;
