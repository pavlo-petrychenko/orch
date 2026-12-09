import { Service } from "@/core/base/service.base.ts";
import {
  type DigestPlan,
  digestPlan,
  lastStruckDay,
} from "@/modules/events/utils/digestSchedule.utils.ts";
import { AppendService, EventLogRepository } from "@/modules/journal/index.ts";

/** Once a day, at `telegram.p3_digest_at` local time, logs that the digest is due; the
 * queue's lifecycle turns that into one Telegram message listing the open P3 events.
 * Whether a day was done is read from the log, so a restart never sends it twice, and a
 * daemon that was down at the time sends it when it comes back. */
export class EventDigestService extends Service {
  readonly name = "digest";
  private readonly appender = this.makeService(AppendService);
  private readonly log = this.makeRepository(EventLogRepository);
  private sent: string | null = null;

  nextDueAt(): number {
    return this.plan().dueAt;
  }

  async tick(): Promise<void> {
    const plan = this.plan();
    if (this.gateways.clock.nowMs() < plan.dueAt) return;
    this.appender.append({ type: "EventDigestDue", day: plan.day }, "daemon:digest");
    this.sent = plan.day;
  }

  private plan(): DigestPlan {
    const now = this.gateways.clock.nowMs();
    return digestPlan(
      now,
      this.gateways.clock.utcOffsetMs(now),
      this.config.telegram.p3DigestAt,
      this.sentDay(),
    );
  }

  private sentDay(): string {
    if (this.sent !== null) return this.sent;
    const entity = this.log.newestEntityOfType("EventDigestDue");
    const now = this.gateways.clock.nowMs();
    this.sent =
      entity === null
        ? lastStruckDay(
            now,
            this.gateways.clock.utcOffsetMs(now),
            this.config.telegram.p3DigestAt,
          )
        : entity.slice(entity.indexOf(":") + 1);
    return this.sent;
  }
}
