const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const HOURS_PER_DAY = 24;

type Parts = { readonly days: number; readonly hours: number; readonly minutes: number };

function parts(ms: number): Parts {
  const totalMinutes = Math.max(0, Math.floor(ms / MS_PER_MINUTE));
  const totalHours = Math.floor(totalMinutes / MINUTES_PER_HOUR);
  return {
    days: Math.floor(totalHours / HOURS_PER_DAY),
    hours: totalHours % HOURS_PER_DAY,
    minutes: totalMinutes % MINUTES_PER_HOUR,
  };
}

/** A wait as short as it reads: `5m`, `2h`, `2h 30m`, `1d 3h`. Under a minute is `<1m`. */
export function compactSpan(ms: number): string {
  const { days, hours, minutes } = parts(ms);
  if (days > 0) return hours === 0 ? `${days}d` : `${days}d ${hours}h`;
  if (hours > 0) return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`;
  return minutes === 0 ? "<1m" : `${minutes}m`;
}

/** The same wait inside a sentence: `6 min`, `2 h`, `2 h 30 min`, `1 d 3 h`. */
export function plainSpan(ms: number): string {
  const { days, hours, minutes } = parts(ms);
  if (days > 0) return hours === 0 ? `${days} d` : `${days} d ${hours} h`;
  if (hours > 0) return minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`;
  return `${Math.max(1, minutes)} min`;
}
