import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { ok } from "@/core/utils/result.utils.ts";
import type {
  WakeAckInput,
  WakeAckOutput,
} from "@/modules/wakes/schemas/wakeAck.schema.ts";
import { WakesService } from "@/modules/wakes/services/wakes.service.ts";

/** Acking is idempotent: an id acked before is neither acked again nor an error; an id
 * orch never issued is reported back as unknown. */
export class WakeAckUseCase extends UseCase<
  WakeAckInput,
  Result<WakeAckOutput, OperationError>
> {
  private readonly wakes = this.makeService(WakesService);

  async execute(input: WakeAckInput): Promise<Result<WakeAckOutput, OperationError>> {
    const result = this.wakes.ack(input.ids, `${this.ctx.caller.scope}:wake_ack`);
    return ok({ acked: [...result.acked], unknown: [...result.unknown] });
  }
}
