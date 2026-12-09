import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import { EventsService } from "@/modules/events/index.ts";
import {
  byPriorityThenAge,
  ProjectionsRepository,
  QueueEventRepository,
  type QueueEvent,
} from "@/modules/journal/index.ts";
import type {
  PlanRow,
  PlansInput,
  PlansOutput,
} from "@/modules/planReview/schemas/plans.schema.ts";

/** `orch plans`: the plans in plan review that are not decided yet, with the link that
 * opens each. An agent sees only its own. */
export class PlansUseCase extends UseCase<
  PlansInput,
  Result<PlansOutput, OperationError>
> {
  private readonly events = this.makeService(EventsService);
  private readonly rows = this.makeRepository(QueueEventRepository);
  private readonly projections = this.makeRepository(ProjectionsRepository);

  async execute(input: PlansInput): Promise<Result<PlansOutput, OperationError>> {
    const caller = this.events.caller();
    const orchestratorId = this.orchestratorFilter(input.orchestrator);
    if (!orchestratorId.ok) return orchestratorId;
    const live =
      caller.role === "agent"
        ? this.rows.liveOfAgent(caller.agentId)
        : this.rows.live(orchestratorId.value);
    const plans = live
      .filter((event) => event.kind === "plan_review")
      .toSorted(byPriorityThenAge)
      .flatMap((event) => this.rowOf(event));
    return ok({ now: this.gateways.clock.nowMs(), plans });
  }

  private rowOf(event: QueueEvent): readonly PlanRow[] {
    if (event.plan === null) return [];
    const source = this.events.sourceOf(event);
    return [
      {
        eventId: event.id,
        state: event.state,
        title: event.title,
        version: event.plan.version,
        from:
          source.agent === null
            ? source.orchestrator
            : `${source.orchestrator} / ${source.agent}`,
        reviewId: event.plan.reviewId,
        url: event.plan.url,
        createdAt: event.createdAt,
        heldUntil: event.state === "snoozed" ? event.snoozedUntil : null,
      },
    ];
  }

  private orchestratorFilter(
    name: string | undefined,
  ): Result<string | null, OperationError> {
    if (name === undefined) return ok(null);
    const found = this.projections.orchestratorByName(name);
    return found === null
      ? err({ code: "not_found", message: `no orchestrator named "${name}"` })
      : ok(found.id);
  }
}
