import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { ok } from "@/core/utils/result.utils.ts";
import type {
  PlansSyncInput,
  PlansSyncOutput,
} from "@/modules/planReview/schemas/plansSync.schema.ts";
import { PlanReconcileService } from "@/modules/planReview/services/planReconcile.service.ts";

/** `orch plans sync`: one reconcile with plan review's own list, now. */
export class PlansSyncUseCase extends UseCase<
  PlansSyncInput,
  Result<PlansSyncOutput, OperationError>
> {
  private readonly reconcile = this.makeService(PlanReconcileService);

  async execute(input: PlansSyncInput): Promise<Result<PlansSyncOutput, OperationError>> {
    return ok(await this.reconcile.run(input.dryRun === true));
  }
}
