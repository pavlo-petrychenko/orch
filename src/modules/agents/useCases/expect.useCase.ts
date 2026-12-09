import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import { MS_PER_HOUR } from "@/modules/agents/constants/agents.constants.ts";
import type {
  ExpectInput,
  ExpectOutput,
} from "@/modules/agents/schemas/expect.schema.ts";
import { AgentsService } from "@/modules/agents/services/agents.service.ts";
import { parseWhen } from "@/modules/agents/utils/when.utils.ts";

/** The caller waits for something outside it (CI, a review) by a deadline. If it is
 * still waiting then, its orchestrator is woken with what did not arrive. */
export class ExpectUseCase extends UseCase<
  ExpectInput,
  Result<ExpectOutput, OperationError>
> {
  private readonly agents = this.makeService(AgentsService);

  async execute(input: ExpectInput): Promise<Result<ExpectOutput, OperationError>> {
    const agent = this.agents.callerAgent("orch_expect");
    if (!agent.ok) return agent;
    const now = this.gateways.clock.nowMs();
    const by = parseWhen(input.by, now);
    if (!by.ok) return err({ code: "invalid_input", message: by.error });
    const maxH = this.config.agents.expectMaxH;
    if (by.value <= now || by.value - now > maxH * MS_PER_HOUR) {
      return err({
        code: "invalid_input",
        message: `by must be in the future and at most ${maxH}h ahead`,
      });
    }
    this.agents.observe(
      agent.value,
      { kind: "expect", what: input.what, by: by.value },
      "agent:expect",
    );
    return ok({ agent: agent.value.name, what: input.what, by: by.value });
  }
}
