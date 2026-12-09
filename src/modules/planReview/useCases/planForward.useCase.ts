import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import { EventsService } from "@/modules/events/index.ts";
import type {
  PlanForwardInput,
  PlanForwardOutput,
} from "@/modules/planReview/schemas/planForward.schema.ts";

/** `orch plans forward <event>`: the orchestrator has read the plan, and the person is asked
 * now. The person may do it too, to skip the wait. */
export class PlanForwardUseCase extends UseCase<
  PlanForwardInput,
  Result<PlanForwardOutput, OperationError>
> {
  private readonly events = this.makeService(EventsService);

  async execute(
    input: PlanForwardInput,
  ): Promise<Result<PlanForwardOutput, OperationError>> {
    const acting = this.events.actable("orch plans forward", input.id);
    if (!acting.ok) return acting;
    const { event } = acting.value;
    if (event.kind !== "plan_review") {
      return err({
        code: "conflict",
        message: `event ${event.id} is a ${event.kind}, not a plan; orch plans lists the plans`,
      });
    }
    if (event.state !== "snoozed") {
      return err({
        code: "conflict",
        message: `plan ${event.id} is ${event.state}: it is not held back, so ${this.config.person.name} has it already or it is decided`,
      });
    }
    const next = this.events.unsnooze(event);
    return ok({
      id: next.id,
      state: next.state,
      note: `sent to ${this.config.person.name}`,
    });
  }
}
