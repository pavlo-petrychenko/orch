import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { formatDurationMs } from "@/core/utils/duration.utils.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import { EventsService } from "@/modules/events/index.ts";
import {
  MAX_SNOOZE_MS,
  MIN_SNOOZE_MS,
  SNOOZE_RANGE_TEXT,
} from "@/modules/queue/constants/queue.constants.ts";
import type { QueueResult } from "@/modules/queue/schemas/queueResult.schema.ts";
import type { SnoozeInput } from "@/modules/queue/schemas/snooze.schema.ts";

/** `orch snooze <event> <duration>`: the event leaves the pings until then, then comes
 * back as open with its age counting on. */
export class SnoozeUseCase extends UseCase<
  SnoozeInput,
  Result<QueueResult, OperationError>
> {
  private readonly events = this.makeService(EventsService);

  async execute(input: SnoozeInput): Promise<Result<QueueResult, OperationError>> {
    if (input.forMs < MIN_SNOOZE_MS || input.forMs > MAX_SNOOZE_MS) {
      return err({
        code: "invalid_input",
        message: `snooze for between ${SNOOZE_RANGE_TEXT}`,
      });
    }
    const acting = this.events.actable("orch snooze", input.id);
    if (!acting.ok) return acting;
    const snoozed = this.events.snooze(
      acting.value.event,
      this.gateways.clock.nowMs() + input.forMs,
    );
    if (!snoozed.ok) return snoozed;
    return ok({
      id: snoozed.value.id,
      state: snoozed.value.state,
      note: `snoozed for ${formatDurationMs(input.forMs)}`,
    });
  }
}
