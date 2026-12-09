import {
  RESTART_RETRY_MAX_MS,
  RESTART_RETRY_MS,
} from "@/modules/orchestrators/constants/orchestrators.constants.ts";

/** How long the supervisor waits after the `failures`-th failed start in a row: 30 s,
 * 1 min, 2 min, 4 min, then every 5 min. */
export function restartDelayMs(failures: number): number {
  const doubled = RESTART_RETRY_MS * 2 ** Math.max(0, failures - 1);
  return Math.min(doubled, RESTART_RETRY_MAX_MS);
}
