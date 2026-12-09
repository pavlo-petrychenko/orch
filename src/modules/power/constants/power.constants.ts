export const CAFFEINATE = "caffeinate";
/** `-i` prevents idle sleep; `-w <pid>` ends caffeinate when that process exits, so a
 * crashed daemon never keeps the Mac awake. */
export const CAFFEINATE_FLAGS = ["-i", "-w"] as const;
