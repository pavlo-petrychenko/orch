import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { parseDurationMs } from "@/core/utils/duration.utils.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import {
  AppendService,
  type Orchestrator,
  ProjectionsRepository,
} from "@/modules/journal/index.ts";
import type {
  WakeMeInput,
  WakeMeOutput,
} from "@/modules/timers/schemas/wakeMe.schema.ts";

const MS_PER_HOUR = 3_600_000;

/** Schedules a durable timer that wakes the orchestrator later. It survives a daemon
 * restart and fires once. Without a known orchestrator the timer still fires and is
 * logged, which is how a person checks the loop from a plain shell. */
export class WakeMeUseCase extends UseCase<
  WakeMeInput,
  Result<WakeMeOutput, OperationError>
> {
  private readonly projections = this.makeRepository(ProjectionsRepository);
  private readonly appender = this.makeService(AppendService);

  async execute(input: WakeMeInput): Promise<Result<WakeMeOutput, OperationError>> {
    const now = this.gateways.clock.nowMs();
    const dueAt = this.dueAt(input, now);
    if (!dueAt.ok) return dueAt;
    const maxMs = this.config.agents.expectMaxH * MS_PER_HOUR;
    if (dueAt.value - now > maxMs) {
      return err({
        code: "invalid_input",
        message: `wake_me is limited to ${this.config.agents.expectMaxH}h ahead`,
      });
    }
    const orchestrator = this.target(input.orchestrator);
    if (!orchestrator.ok) return orchestrator;

    const appended = this.appender.append(
      {
        type: "WakeMeRequested",
        orchestratorId: orchestrator.value?.id ?? null,
        reason: input.reason,
        dueAt: dueAt.value,
      },
      `${this.ctx.caller.scope}:wake_me`,
    );
    return ok({
      timerId: appended.timerIds[0] ?? "",
      dueAt: dueAt.value,
      inMs: Math.max(0, dueAt.value - now),
      orchestrator: orchestrator.value?.name ?? null,
    });
  }

  private dueAt(input: WakeMeInput, now: number): Result<number, OperationError> {
    if (input.in !== undefined) {
      const duration = parseDurationMs(input.in);
      if (!duration.ok) return err({ code: "invalid_input", message: duration.error });
      return ok(now + duration.value);
    }
    const at = Date.parse(input.at ?? "");
    if (Number.isNaN(at)) {
      return err({
        code: "invalid_input",
        message: `not an ISO 8601 time: "${input.at}"`,
      });
    }
    return ok(Math.max(now, at));
  }

  private target(name: string | undefined): Result<Orchestrator | null, OperationError> {
    if (name !== undefined) {
      const named = this.projections.orchestratorByName(name);
      return named === null
        ? err({ code: "not_found", message: `no orchestrator named "${name}"` })
        : ok(named);
    }
    const terminalId = this.ctx.caller.terminalId;
    return ok(
      terminalId === null ? null : this.projections.orchestratorByTerminal(terminalId),
    );
  }
}
