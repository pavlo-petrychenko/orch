import { Service } from "@/core/base/service.base.ts";
import { MS_PER_SECOND } from "@/modules/planReview/constants/planReview.constants.ts";

/** Agents that called `plan_review_submit` and whose plan has not been announced by
 * plan review yet. The plan event log is how orch learns of a plan; when no line comes
 * within `plan_review.fallback_s` (an older server, a submit with no terminal), the
 * tool call itself puts the agent in `waiting_person`. One instance per daemon: the
 * hook path writes it, the tail's ticker reads it. */
export class PlanFallbackService extends Service {
  private readonly submitted = new Map<string, number>();

  /** The agent called the submit tool at `at`. A second call restarts the wait. */
  expect(agentId: string, at: number): void {
    this.submitted.set(agentId, at);
  }

  /** The plan was announced (or decided): the fallback is not needed. */
  settle(agentId: string): void {
    this.submitted.delete(agentId);
  }

  /** When the earliest waiting agent is due, or null when none waits. */
  nextDueAt(): number | null {
    const times = [...this.submitted.values()];
    return times.length === 0 ? null : Math.min(...times) + this.waitMs();
  }

  /** The agents whose wait is over, taken off the list. */
  takeDue(now: number): readonly string[] {
    const due = [...this.submitted]
      .filter(([, at]) => at + this.waitMs() <= now)
      .map(([agentId]) => agentId);
    for (const agentId of due) this.submitted.delete(agentId);
    return due;
  }

  private waitMs(): number {
    return this.config.planReview.fallbackS * MS_PER_SECOND;
  }
}
