import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import type {
  StatusSetInput,
  StatusSetOutput,
} from "@/modules/agents/schemas/statusSet.schema.ts";
import { AgentsService } from "@/modules/agents/services/agents.service.ts";
import { parseWhen } from "@/modules/agents/utils/when.utils.ts";

/** Records how the caller's turn ends. Nothing changes until its `Stop`: then `done`
 * and `need_orchestrator` wake the orchestrator, and `background` waits until `until`. */
export class StatusSetUseCase extends UseCase<
  StatusSetInput,
  Result<StatusSetOutput, OperationError>
> {
  private readonly agents = this.makeService(AgentsService);

  async execute(input: StatusSetInput): Promise<Result<StatusSetOutput, OperationError>> {
    const agent = this.agents.callerAgent("orch_status_set");
    if (!agent.ok) return agent;
    let until: number | null = null;
    if (input.until !== undefined) {
      const parsed = parseWhen(input.until, this.gateways.clock.nowMs());
      if (!parsed.ok) return err({ code: "invalid_input", message: parsed.error });
      until = parsed.value;
    }
    this.agents.observe(
      agent.value,
      { kind: "declare", declaration: input.state, until, note: input.note },
      "agent:status_set",
    );
    return ok({
      agent: agent.value.name,
      state: input.state,
      until,
      note: input.note,
      appliesAt: "turn end",
    });
  }
}
