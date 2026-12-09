import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { formatDurationMs, parseDurationMs } from "@/core/utils/duration.utils.ts";
import { err } from "@/core/utils/result.utils.ts";
import { AgentsService } from "@/modules/agents/index.ts";
import type {
  LockAcquireInput,
  LockAcquireOutput,
} from "@/modules/messaging/schemas/lock.schema.ts";
import { LocksService } from "@/modules/messaging/services/locks.service.ts";

/** Asks for a named lock for at most `ttl`. Free: the caller holds it at once. Held:
 * the caller waits in line, `waiting_external` until its turn. The TTL is required and
 * capped by `locks.max_ttl_min`, so a holder that forgets cannot block the line. */
export class LockAcquireUseCase extends UseCase<
  LockAcquireInput,
  Result<LockAcquireOutput, OperationError>
> {
  private readonly agents = this.makeService(AgentsService);
  private readonly locks = this.makeService(LocksService);

  async execute(
    input: LockAcquireInput,
  ): Promise<Result<LockAcquireOutput, OperationError>> {
    const agent = this.agents.callerAgent("orch_lock_acquire");
    if (!agent.ok) return agent;
    const ttl = parseDurationMs(input.ttl);
    if (!ttl.ok) return err({ code: "invalid_input", message: ttl.error });
    const max = this.locks.maxTtlMs();
    if (ttl.value <= 0 || ttl.value > max) {
      return err({
        code: "invalid_input",
        message: `ttl must be more than 0 and at most ${formatDurationMs(max)} (locks.max_ttl_min)`,
      });
    }
    return this.locks.acquire(agent.value, input.name, input.reason, ttl.value);
  }
}
