import { UseCase } from "@/core/base/useCase.base.ts";
import type { HookAnswer, HookEnvelope } from "@/core/schemas/hookEnvelope.schema.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { ok } from "@/core/utils/result.utils.ts";
import { OwnershipService } from "@/modules/agents/index.ts";
import { AgentSignalsService } from "@/modules/signals/services/agentSignals.service.ts";
import { OrchestratorSignalsService } from "@/modules/signals/services/orchestratorSignals.service.ts";

const NO_DECISION: HookAnswer = { claude: null };

/** Every Claude Code hook lands here. A terminal orch does not own returns at once,
 * from the in-memory ownership map, and logs nothing: the hooks are global, so this is
 * almost every call. Anything that goes wrong answers "no decision": a hook fails open. */
export class HookSignalUseCase extends UseCase<
  HookEnvelope,
  Result<HookAnswer, OperationError>
> {
  private readonly ownership = this.makeShared(OwnershipService);

  async execute(envelope: HookEnvelope): Promise<Result<HookAnswer, OperationError>> {
    const terminalId = envelope.terminalId;
    if (terminalId === null) return ok(NO_DECISION);
    const owner = this.ownership.ownerOf(terminalId);
    if (owner === null) return ok(NO_DECISION);
    try {
      const claude =
        owner.role === "agent"
          ? await this.makeService(AgentSignalsService).handle(
              owner.agentId,
              terminalId,
              envelope,
            )
          : await this.makeService(OrchestratorSignalsService).handle(
              owner.orchestratorId,
              terminalId,
              envelope,
            );
      return ok({ claude });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.gateways.logger.error(
        `hook ${envelope.event} from ${terminalId} failed open: ${reason}`,
      );
      return ok(NO_DECISION);
    }
  }
}
