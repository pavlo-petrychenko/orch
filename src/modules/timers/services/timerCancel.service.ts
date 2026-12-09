import { Service } from "@/core/base/service.base.ts";
import { TimersRepository } from "@/modules/timers/repositories/timers.repository.ts";

/** Takes timers away without firing them: what an orchestrator closed for good leaves
 * behind. */
export class TimerCancelService extends Service {
  private readonly timers = this.makeRepository(TimersRepository);

  /** Its pending `wake_me` timers; the others go stale on their own, because the
   * wakes, chain and agents they belong to have moved on. Says how many. */
  forOrchestrator(orchestratorId: string): number {
    return this.timers.cancelWakeMe(orchestratorId, this.gateways.clock.nowMs());
  }
}
