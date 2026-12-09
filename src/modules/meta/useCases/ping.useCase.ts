import { UseCase } from "@/core/base/useCase.base.ts";
import { PROTOCOL_VERSION } from "@/core/constants/protocol.constants.ts";
import { ORCH_VERSION } from "@/core/constants/version.constants.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { ok } from "@/core/utils/result.utils.ts";
import type { PingInput, PingOutput } from "@/modules/meta/schemas/ping.schema.ts";

/** Answers for the process it runs in, which is the daemon when called over RPC. */
export class PingUseCase extends UseCase<PingInput, Result<PingOutput, OperationError>> {
  async execute(_input: PingInput): Promise<Result<PingOutput, OperationError>> {
    const { proc, clock } = this.gateways;
    const uptimeMs = proc.uptimeMs();
    return ok({
      pong: true,
      version: ORCH_VERSION,
      protocol: PROTOCOL_VERSION,
      pid: proc.currentPid(),
      uptimeMs,
      startedAtMs: Math.max(0, clock.nowMs() - uptimeMs),
    });
  }
}
