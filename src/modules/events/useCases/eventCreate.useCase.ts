import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import { DEFAULT_PRIORITY } from "@/modules/events/constants/events.constants.ts";
import { blocksToJson } from "@/modules/events/schemas/blocks.schema.ts";
import type {
  EventCreateInput,
  EventCreateOutput,
} from "@/modules/events/schemas/eventCreate.schema.ts";
import { EventsService } from "@/modules/events/services/events.service.ts";
import {
  checkRequiredBlocks,
  defaultLine,
  imageIdsOf,
  missingImagesMessage,
} from "@/modules/events/utils/blockRules.utils.ts";
import { nextStep } from "@/modules/events/utils/nextStep.utils.ts";
import { ImageStoreService } from "@/modules/images/index.ts";

/** Puts an item in front of the person. The kind's required blocks are checked first, and
 * every image block must name a file in the store, so what reaches the queue is
 * complete. */
export class EventCreateUseCase extends UseCase<
  EventCreateInput,
  Result<EventCreateOutput, OperationError>
> {
  private readonly events = this.makeService(EventsService);
  private readonly images = this.makeService(ImageStoreService);

  async execute(
    input: EventCreateInput,
  ): Promise<Result<EventCreateOutput, OperationError>> {
    const raiser = this.events.raiser("orch_event_create");
    if (!raiser.ok) return raiser;
    const required = checkRequiredBlocks(input.kind, input.blocks);
    if (!required.ok) return err({ code: "invalid_input", message: required.error });
    const missing = await this.images.missing(imageIdsOf(input.blocks));
    if (missing.length > 0) {
      return err({ code: "invalid_input", message: missingImagesMessage(missing) });
    }
    const { event, deduped } = this.events.create(raiser.value, {
      kind: input.kind,
      priority: input.priority ?? DEFAULT_PRIORITY,
      title: input.title,
      line: input.line ?? defaultLine(input.blocks),
      blocks: blocksToJson(input.blocks),
      dedupeKey: input.dedupeKey ?? null,
      permission: null,
    });
    return ok({
      id: event.id,
      kind: event.kind,
      priority: event.priority,
      state: event.state,
      deduped,
      next: nextStep(event.kind, event.id, this.config.person),
    });
  }
}
