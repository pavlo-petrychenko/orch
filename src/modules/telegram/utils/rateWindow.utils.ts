import {
  ONE_MINUTE_MS,
  ONE_SECOND_MS,
} from "@/modules/telegram/constants/telegram.constants.ts";
import type { RateLimits } from "@/modules/telegram/types/telegram.typedefs.ts";

/** Send times still inside the longest window, oldest first. */
export function pruneSends(sentAt: readonly number[], now: number): readonly number[] {
  return sentAt.filter((at) => at > now - ONE_MINUTE_MS);
}

function waitForWindow(
  sentAt: readonly number[],
  now: number,
  windowMs: number,
  limit: number,
): number {
  const inWindow = sentAt.filter((at) => at > now - windowMs);
  if (inWindow.length < limit) return 0;
  const oldest = inWindow[inWindow.length - limit] ?? now;
  return Math.max(0, oldest + windowMs - now);
}

/** How long to wait before the next send may go: the per-second and per-minute sliding
 * windows, and a block a 429 asked for. Zero means "send now". */
export function rateWaitMs(
  sentAt: readonly number[],
  now: number,
  limits: RateLimits,
  blockedUntil: number,
): number {
  return Math.max(
    blockedUntil - now,
    waitForWindow(sentAt, now, ONE_SECOND_MS, limits.perSecond),
    waitForWindow(sentAt, now, ONE_MINUTE_MS, limits.perMinute),
    0,
  );
}
