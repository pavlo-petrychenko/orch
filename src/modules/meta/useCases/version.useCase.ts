import { UseCase } from "@/core/base/useCase.base.ts";
import { PROTOCOL_VERSION } from "@/core/constants/protocol.constants.ts";
import { ORCH_VERSION } from "@/core/constants/version.constants.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { ok } from "@/core/utils/result.utils.ts";
import type {
  VersionInput,
  VersionOutput,
} from "@/modules/meta/schemas/version.schema.ts";

/** The version of the binary that runs it: the CLI's own, not the daemon's. */
export class VersionUseCase extends UseCase<
  VersionInput,
  Result<VersionOutput, OperationError>
> {
  async execute(_input: VersionInput): Promise<Result<VersionOutput, OperationError>> {
    return ok({ version: ORCH_VERSION, protocol: PROTOCOL_VERSION });
  }
}
