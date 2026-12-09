import type { Result } from "@/core/types/result.typedefs.ts";
import { parseDurationMs } from "@/core/utils/duration.utils.ts";

/** A point in time from a duration (`30m`, `2h`: from `now`) or an ISO 8601 time. */
export function parseWhen(text: string, now: number): Result<number, string> {
  const duration = parseDurationMs(text);
  if (duration.ok) return { ok: true, value: now + duration.value };
  const at = Date.parse(text);
  if (Number.isNaN(at)) {
    return {
      ok: false,
      error: `not a duration or an ISO 8601 time: "${text}" (use 30m, 2h or 2026-12-07T18:00Z)`,
    };
  }
  return { ok: true, value: at };
}
