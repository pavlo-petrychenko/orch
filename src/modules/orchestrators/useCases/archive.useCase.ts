import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import { AppendService, ProjectionsRepository } from "@/modules/journal/index.ts";
import type {
  ArchiveInput,
  ArchiveOutput,
} from "@/modules/orchestrators/schemas/archive.schema.ts";

/** `orch archive`: orch stops supervising the orchestrator and never starts it again,
 * and the board drops it. Its session, terminal, home and rows are left as they are.
 * Also for one registered by hand, which orch never restarted anyway. */
export class ArchiveUseCase extends UseCase<
  ArchiveInput,
  Result<ArchiveOutput, OperationError>
> {
  private readonly projections = this.makeRepository(ProjectionsRepository);
  private readonly appender = this.makeService(AppendService);

  async execute(input: ArchiveInput): Promise<Result<ArchiveOutput, OperationError>> {
    const orchestrator = this.projections.orchestratorByName(input.name);
    if (orchestrator === null) {
      return err({ code: "not_found", message: `no orchestrator named "${input.name}"` });
    }
    this.appender.append(
      { type: "OrchestratorArchived", orchestratorId: orchestrator.id },
      `${this.ctx.caller.scope}:archive`,
    );
    return ok({
      orchestratorId: orchestrator.id,
      name: orchestrator.name,
      terminal: orchestrator.terminalId,
    });
  }
}
