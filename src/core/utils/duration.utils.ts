import type { Result } from "@/core/types/result.typedefs.ts";

const UNIT_MS = new Map([
  ["ms", 1],
  ["s", 1000],
  ["m", 60_000],
  ["h", 3_600_000],
  ["d", 86_400_000],
]);

const DURATION = /^(\d+(?:\.\d+)?)(ms|s|m|h|d)?$/;

/** `90`, `3s`, `5m`, `1.5h`, `1d` in milliseconds. A bare number is seconds. */
export function parseDurationMs(text: string): Result<number, string> {
  const match = DURATION.exec(text.trim());
  if (match === null) {
    return { ok: false, error: `not a duration: "${text}" (use 30s, 5m, 2h or 1d)` };
  }
  const amount = Number(match[1]);
  const unit = UNIT_MS.get(match[2] ?? "s") ?? 1000;
  return { ok: true, value: Math.round(amount * unit) };
}

/** `3s`, `4m 5s`, `2h 0m` - for people, so the largest two units are enough. */
export function formatDurationMs(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return seconds === 0 ? `${minutes}m` : `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}
