import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import type {
  EventResolveInput,
  EventResolveOutput,
} from "@/modules/events/schemas/eventResolve.schema.ts";
import { EventsService } from "@/modules/events/services/events.service.ts";

const DEFAULT_REASON = "resolved";

/** Closes an event. The agent that raised it may, when it no longer needs the person; an
 * orchestrator may for its own agents' events; the person may for any. The reason is shown
 * in Activity. Closing a closed event is not an error. */
export class EventResolveUseCase extends UseCase<
  EventResolveInput,
  Result<EventResolveOutput, OperationError>
> {
  private readonly events = this.makeService(EventsService);

  async execute(
    input: EventResolveInput,
  ): Promise<Result<EventResolveOutput, OperationError>> {
    const found = this.events.find(input.id);
    if (!found.ok) return found;
    if (!this.events.mayClose(found.value)) {
      return err({ code: "forbidden", message: `event ${input.id} is not yours` });
    }
    const by = this.events.caller().role;
    const resolved = this.events.resolve(found.value, by, input.reason ?? DEFAULT_REASON);
    return ok({
      id: resolved.id,
      state: resolved.state,
      by: resolved.resolution?.by ?? by,
      reason: resolved.resolution?.reason ?? input.reason ?? DEFAULT_REASON,
    });
  }
}
