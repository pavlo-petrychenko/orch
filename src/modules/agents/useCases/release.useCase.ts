import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { ok } from "@/core/utils/result.utils.ts";
import { LABEL_AGENT, LABEL_OWNER } from "@/modules/agents/constants/agents.constants.ts";
import type {
  ReleaseInput,
  ReleaseOutput,
} from "@/modules/agents/schemas/release.schema.ts";
import { AgentLookupService } from "@/modules/agents/services/agentLookup.service.ts";
import { OwnershipService } from "@/modules/agents/services/ownership.service.ts";
import { AppendService } from "@/modules/journal/index.ts";

/** Lets an agent go: its labels are removed, it becomes `released`, and its timers go
 * stale. The terminal and the session are not touched. */
export class ReleaseUseCase extends UseCase<
  ReleaseInput,
  Result<ReleaseOutput, OperationError>
> {
  private readonly lookup = this.makeService(AgentLookupService);
  private readonly appender = this.makeService(AppendService);
  private readonly ownership = this.makeShared(OwnershipService);

  async execute(input: ReleaseInput): Promise<Result<ReleaseOutput, OperationError>> {
    const found = this.lookup.find(input.agent, input.orchestrator);
    if (!found.ok) return found;
    const agent = found.value;
    const unlabelled = await this.gateways.herdrCore.terminalLabel(agent.terminalId, {
      [LABEL_OWNER]: "",
      [LABEL_AGENT]: "",
    });
    if (!unlabelled.ok) {
      this.gateways.logger.warn(
        `release ${agent.name}: labels not removed: ${unlabelled.error.message}`,
      );
    }
    this.appender.append(
      { type: "AgentReleased", agentId: agent.id },
      `${this.ctx.caller.scope}:release`,
    );
    this.ownership.invalidate();
    return ok({ agentId: agent.id, name: agent.name, terminal: agent.terminalId });
  }
}
