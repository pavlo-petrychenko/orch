import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import { BOARD_ACTIVITY_LIMIT } from "@/modules/events/constants/events.constants.ts";
import type {
  EventListInput,
  EventListOutput,
} from "@/modules/events/schemas/eventList.schema.ts";
import { EventsService } from "@/modules/events/services/events.service.ts";
import { toSummary } from "@/modules/events/utils/eventView.utils.ts";
import {
  byPriorityThenAge,
  ProjectionsRepository,
  QueueEventRepository,
  type QueueEvent,
} from "@/modules/journal/index.ts";

const ONE_DAY_MS = 86_400_000;

/** `orch queue`: what waits on the person, highest priority first, then oldest. An agent
 * sees only its own events; everyone else sees the whole queue, or one orchestrator's.
 * `all` adds what finished in the last day. */
export class EventListUseCase extends UseCase<
  EventListInput,
  Result<EventListOutput, OperationError>
> {
  private readonly events = this.makeService(EventsService);
  private readonly rows = this.makeRepository(QueueEventRepository);
  private readonly projections = this.makeRepository(ProjectionsRepository);

  async execute(input: EventListInput): Promise<Result<EventListOutput, OperationError>> {
    const caller = this.events.caller();
    const orchestratorId = this.orchestratorFilter(input.orchestrator);
    if (!orchestratorId.ok) return orchestratorId;
    const now = this.gateways.clock.nowMs();
    const live =
      caller.role === "agent"
        ? this.rows.liveOfAgent(caller.agentId)
        : this.rows.live(orchestratorId.value);
    const finished =
      input.all === true ? this.finished(caller, orchestratorId.value, now) : [];
    const sorted = [...live.toSorted(byPriorityThenAge), ...finished];
    return ok({
      now,
      events: sorted.map((event) => toSummary(event, this.events.sourceOf(event))),
    });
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

  private finished(
    caller: ReturnType<EventsService["caller"]>,
    orchestratorId: string | null,
    now: number,
  ): readonly QueueEvent[] {
    return this.rows
      .finishedSince(now - ONE_DAY_MS, BOARD_ACTIVITY_LIMIT)
      .filter((event) => {
        if (caller.role === "agent") return event.agentId === caller.agentId;
        return orchestratorId === null || event.orchestratorId === orchestratorId;
      });
  }
}
