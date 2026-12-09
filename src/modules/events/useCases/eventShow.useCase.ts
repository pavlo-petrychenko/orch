import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import type {
  EventShowInput,
  EventShowOutput,
} from "@/modules/events/schemas/eventShow.schema.ts";
import { EventsService } from "@/modules/events/services/events.service.ts";
import { answerHint } from "@/modules/events/utils/answerParse.utils.ts";
import { toView } from "@/modules/events/utils/eventView.utils.ts";

/** `orch show <event>`: one event in full. An agent may open only its own. */
export class EventShowUseCase extends UseCase<
  EventShowInput,
  Result<EventShowOutput, OperationError>
> {
  private readonly events = this.makeService(EventsService);

  async execute(input: EventShowInput): Promise<Result<EventShowOutput, OperationError>> {
    const found = this.events.find(input.id);
    if (!found.ok) return found;
    const caller = this.events.caller();
    if (caller.role === "agent" && found.value.agentId !== caller.agentId) {
      return err({ code: "forbidden", message: `event ${input.id} is not yours` });
    }
    return ok({
      now: this.gateways.clock.nowMs(),
      imagesDir: this.ctx.paths.images,
      hint: answerHint(found.value),
      event: toView(found.value, this.events.sourceOf(found.value)),
    });
  }
}
