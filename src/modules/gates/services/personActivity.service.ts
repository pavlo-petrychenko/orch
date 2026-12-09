import { Service } from "@/core/base/service.base.ts";
import { AppendService, entityKey, EventLogRepository } from "@/modules/journal/index.ts";

const MS_PER_MINUTE = 60_000;

/** Which terminals the person is at right now. An orchestrator's AskUserQuestion is allowed
 * only while the person is, since only then will the person see it. Their window starts when the person types to
 * the terminal and again when the person answers a question there, and lasts
 * `agents.person_active_min`. It lives in the event log, not in memory: a daemon restart
 * in the middle of a chat must not send their next question to the queue. */
export class PersonActivityService extends Service {
  private readonly appender = this.makeService(AppendService);
  private readonly log = this.makeRepository(EventLogRepository);

  touch(terminalId: string, source: string): void {
    this.appender.append({ type: "PersonActive", terminalId }, source);
  }

  isActive(terminalId: string): boolean {
    const last = this.log.latestAtOf(entityKey("terminal", terminalId), "PersonActive");
    if (last === null) return false;
    const window = this.config.agents.personActiveMin * MS_PER_MINUTE;
    return last + window > this.gateways.clock.nowMs();
  }
}
