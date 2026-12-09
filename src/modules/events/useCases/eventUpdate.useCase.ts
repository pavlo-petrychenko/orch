import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import { blocksToJson } from "@/modules/events/schemas/blocks.schema.ts";
import type {
  EventUpdateInput,
  EventUpdateOutput,
} from "@/modules/events/schemas/eventUpdate.schema.ts";
import { EventsService } from "@/modules/events/services/events.service.ts";
import {
  checkRequiredBlocks,
  imageIdsOf,
  missingImagesMessage,
} from "@/modules/events/utils/blockRules.utils.ts";
import { ImageStoreService } from "@/modules/images/index.ts";

/** Changes an event its caller raised and the person has not answered, or asks them again on
 * one handed back to the caller (an orchestrator may do so for an event of one of its
 * agents). New blocks are held to the same rules as when it was raised,
 * and the update resets the age the stale timer counts from: the event is still wanted. */
export class EventUpdateUseCase extends UseCase<
  EventUpdateInput,
  Result<EventUpdateOutput, OperationError>
> {
  private readonly events = this.makeService(EventsService);
  private readonly images = this.makeService(ImageStoreService);

  async execute(
    input: EventUpdateInput,
  ): Promise<Result<EventUpdateOutput, OperationError>> {
    const raiser = this.events.raiser("orch_event_update");
    if (!raiser.ok) return raiser;
    const owned = this.events.updatable(raiser.value, input.id);
    if (!owned.ok) return owned;
    if (input.blocks !== undefined) {
      const required = checkRequiredBlocks(owned.value.kind, input.blocks);
      if (!required.ok) return err({ code: "invalid_input", message: required.error });
      const missing = await this.images.missing(imageIdsOf(input.blocks));
      if (missing.length > 0) {
        return err({ code: "invalid_input", message: missingImagesMessage(missing) });
      }
    }
    const updated = this.events.update(owned.value, {
      title: input.title ?? null,
      line: input.line ?? null,
      priority: input.priority ?? null,
      blocks: input.blocks === undefined ? null : blocksToJson(input.blocks),
    });
    if (!updated.ok) return updated;
    return ok({
      id: updated.value.id,
      state: updated.value.state,
      priority: updated.value.priority,
    });
  }
}
