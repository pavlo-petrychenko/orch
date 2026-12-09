import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { ok } from "@/core/utils/result.utils.ts";
import { type Caller, EventsService } from "@/modules/events/index.ts";
import type {
  GrantsListInput,
  GrantsListOutput,
} from "@/modules/messaging/schemas/grant.schema.ts";
import {
  type GrantScope,
  GrantsService,
} from "@/modules/messaging/services/grants.service.ts";

/** The grants in force: an agent sees its own, an orchestrator its agents', and the person
 * everyone's. `agent` narrows the list by name or id. */
export class GrantsListUseCase extends UseCase<
  GrantsListInput,
  Result<GrantsListOutput, OperationError>
> {
  private readonly events = this.makeService(EventsService);
  private readonly grants = this.makeService(GrantsService);

  async execute(
    input: GrantsListInput,
  ): Promise<Result<GrantsListOutput, OperationError>> {
    const caller = this.events.caller();
    const scope = this.scopeOf(caller);
    const named = input.agent;
    const grants = this.grants
      .inForce(scope)
      .filter(
        (grant) =>
          named === undefined || grant.agent === named || grant.agentId === named,
      );
    return ok({ now: this.gateways.clock.nowMs(), grants });
  }

  private scopeOf(caller: Caller): GrantScope {
    if (caller.role === "agent") return { agentId: caller.agentId };
    if (caller.role === "orchestrator") return { orchestratorId: caller.orchestratorId };
    return {};
  }
}
