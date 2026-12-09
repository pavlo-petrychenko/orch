import { Service } from "@/core/base/service.base.ts";
import { ONE_SECOND_MS } from "@/modules/telegram/constants/telegram.constants.ts";
import { pruneSends, rateWaitMs } from "@/modules/telegram/utils/rateWindow.utils.ts";

/** The per-chat budget: `telegram.rate_per_second` and `telegram.rate_per_minute`, and
 * a hard stop until a 429's `retry_after` has passed. Held in memory by the one
 * long-lived sender in the daemon. */
export class RateLimiterService extends Service {
  private sentAt: readonly number[] = [];
  private blockedUntil = 0;

  waitMs(): number {
    const now = this.gateways.clock.nowMs();
    this.sentAt = pruneSends(this.sentAt, now);
    const { ratePerSecond, ratePerMinute } = this.config.telegram;
    return rateWaitMs(
      this.sentAt,
      now,
      { perSecond: ratePerSecond, perMinute: ratePerMinute },
      this.blockedUntil,
    );
  }

  recordSend(): void {
    this.sentAt = [...this.sentAt, this.gateways.clock.nowMs()];
  }

  blockFor(seconds: number): void {
    this.blockedUntil = Math.max(
      this.blockedUntil,
      this.gateways.clock.nowMs() + seconds * ONE_SECOND_MS,
    );
  }
}
