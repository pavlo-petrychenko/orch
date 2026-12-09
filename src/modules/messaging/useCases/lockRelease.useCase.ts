import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { AgentsService } from "@/modules/agents/index.ts";
import type {
  LockReleaseInput,
  LockReleaseOutput,
} from "@/modules/messaging/schemas/lock.schema.ts";
import { LocksService } from "@/modules/messaging/services/locks.service.ts";

/** Gives a lock back (the next in line has it), or leaves the line for it. */
export class LockReleaseUseCase extends UseCase<
  LockReleaseInput,
  Result<LockReleaseOutput, OperationError>
> {
  private readonly agents = this.makeService(AgentsService);
  private readonly locks = this.makeService(LocksService);

  async execute(
    input: LockReleaseInput,
  ): Promise<Result<LockReleaseOutput, OperationError>> {
    const agent = this.agents.callerAgent("orch_lock_release");
    if (!agent.ok) return agent;
    return this.locks.release(agent.value, input.name);
  }
}
