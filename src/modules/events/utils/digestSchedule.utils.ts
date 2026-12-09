const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;
const MINUTES_PER_HOUR = 60;

/** The local calendar day of a moment, `YYYY-MM-DD`; `offsetMs` is local time minus UTC. */
export function localDay(atMs: number, offsetMs: number): string {
  return new Date(atMs + offsetMs).toISOString().slice(0, 10);
}

/** The moment, in epoch ms, when local clock `HH:MM` strikes on local `day`. */
export function localTimeOn(day: string, clock: string, offsetMs: number): number {
  const [hours = 0, minutes = 0] = clock.split(":").map(Number);
  const midnightUtc = Date.parse(`${day}T00:00:00.000Z`);
  return midnightUtc + (hours * MINUTES_PER_HOUR + minutes) * MS_PER_MINUTE - offsetMs;
}

/** The local day after `day`. */
export function nextDay(day: string): string {
  return localDay(Date.parse(`${day}T00:00:00.000Z`) + MS_PER_DAY, 0);
}

/** The newest day whose digest time has already struck. A daemon with no digest on
 * record starts from it, so a first start in the evening does not send at once. */
export function lastStruckDay(nowMs: number, offsetMs: number, at: string): string {
  const today = localDay(nowMs, offsetMs);
  if (localTimeOn(today, at, offsetMs) <= nowMs) return today;
  return localDay(Date.parse(`${today}T00:00:00.000Z`) - MS_PER_DAY, 0);
}

export type DigestPlan = {
  /** The day whose digest is the next to send. */
  readonly day: string;
  /** When that digest is due. */
  readonly dueAt: number;
};

/** The next digest to send: the day after the newest one sent. A daemon that was down
 * at the digest time sends it on the next start, once, not once per missed day. */
export function digestPlan(
  nowMs: number,
  offsetMs: number,
  at: string,
  sentDay: string,
): DigestPlan {
  const today = localDay(nowMs, offsetMs);
  const day = sentDay >= today ? nextDay(sentDay) : today;
  return { day, dueAt: localTimeOn(day, at, offsetMs) };
}
