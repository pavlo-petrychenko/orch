/** The wait before attempt `attempts + 1`, from the configured schedule in seconds;
 * null once the schedule is used up, which means the row has failed. */
export function backoffMs(attempts: number, scheduleS: readonly number[]): number | null {
  const seconds = scheduleS[attempts - 1];
  return seconds === undefined ? null : seconds * 1000;
}
