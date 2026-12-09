import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { ok } from "@/core/utils/result.utils.ts";
import type {
  AdminRebuildInput,
  AdminRebuildOutput,
} from "@/modules/journal/schemas/adminRebuild.schema.ts";
import { RebuildService } from "@/modules/journal/services/rebuild.service.ts";

export class AdminRebuildUseCase extends UseCase<
  AdminRebuildInput,
  Result<AdminRebuildOutput, OperationError>
> {
  private readonly rebuilder = this.makeService(RebuildService);

  async execute(
    _input: AdminRebuildInput,
  ): Promise<Result<AdminRebuildOutput, OperationError>> {
    const counts = this.rebuilder.rebuild();
    this.gateways.logger.info(`rebuilt projections from ${counts.events} events`);
    return ok(counts);
  }
}
