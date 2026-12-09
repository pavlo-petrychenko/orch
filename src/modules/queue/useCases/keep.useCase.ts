import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { ok } from "@/core/utils/result.utils.ts";
import { EventsService } from "@/modules/events/index.ts";
import type { KeepInput } from "@/modules/queue/schemas/keep.schema.ts";
import type { QueueResult } from "@/modules/queue/schemas/queueResult.schema.ts";

/** `orch keep <event>`: the person wants a stale event to stay, so it is not removed. */
export class KeepUseCase extends UseCase<KeepInput, Result<QueueResult, OperationError>> {
  private readonly events = this.makeService(EventsService);

  async execute(input: KeepInput): Promise<Result<QueueResult, OperationError>> {
    const acting = this.events.actable("orch keep", input.id);
    if (!acting.ok) return acting;
    const kept = this.events.keep(acting.value.event);
    if (!kept.ok) return kept;
    return ok({
      id: kept.value.id,
      state: kept.value.state,
      note: "kept: it is not removed",
    });
  }
}
