import { UseCase } from "@/core/base/useCase.base.ts";
import type { HookEnvelope } from "@/core/schemas/hookEnvelope.schema.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import type { HookIngestOutput } from "@/modules/daemon/schemas/hookIngest.schema.ts";

/** Receives the envelope `orch hook <event>` forwards and hands it to the hook
 * registered for that event. An event nobody handles is accepted and dropped: Claude
 * fires hooks orch does not use yet, and rejecting them would only make noise. */
export class HookIngestUseCase extends UseCase<
  HookEnvelope,
  Result<HookIngestOutput, OperationError>
> {
  async execute(
    envelope: HookEnvelope,
  ): Promise<Result<HookIngestOutput, OperationError>> {
    const result = await this.ctx.registry.invokeHook(this.ctx, {
      event: envelope.event,
      payload: envelope,
    });
    if (result.ok) {
      return { ok: true, value: { accepted: true, handled: true, result: result.value } };
    }
    if (result.error.code === "not_found") {
      return { ok: true, value: { accepted: true, handled: false, result: null } };
    }
    return result;
  }
}
