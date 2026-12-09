import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { ok } from "@/core/utils/result.utils.ts";
import { AgentRepository, EventLogRepository } from "@/modules/journal/index.ts";
import type {
  UiActionInput,
  UiActionOutput,
} from "@/modules/ui/schemas/uiAction.schema.ts";

const VERB = "open-agent";

/** `orch ui open-agent <agent> [orchestrator]`: where an agent's session is now, by id
 * or by name. Showing it is the UI's own work in Herdr; this only answers from orch's
 * state when the board the UI holds is older than the terminal. */
export class UiOpenAgentUseCase extends UseCase<
  UiActionInput,
  Result<UiActionOutput, OperationError>
> {
  private readonly agents = this.makeRepository(AgentRepository);
  private readonly log = this.makeRepository(EventLogRepository);

  async execute(input: UiActionInput): Promise<Result<UiActionOutput, OperationError>> {
    const [key, orchestratorId] = input.args;
    const rev = this.log.latestSeq();
    const agent = this.agents
      .live()
      .find(
        (candidate) =>
          (candidate.id === key || candidate.name === key) &&
          (orchestratorId === undefined || candidate.orchestratorId === orchestratorId),
      );
    if (key === undefined || agent === undefined) {
      return ok({
        ok: false,
        verb: VERB,
        rev,
        value: null,
        error: { code: "not_found", message: `no agent ${key ?? "(none given)"}` },
      });
    }
    return ok({
      ok: true,
      verb: VERB,
      rev,
      value: {
        agentId: agent.id,
        name: agent.name,
        orchestratorId: agent.orchestratorId,
        terminalId: agent.terminalId === "" ? null : agent.terminalId,
        spaceId: agent.start?.spaceId ?? null,
        state: agent.state,
      },
      error: null,
    });
  }
}
