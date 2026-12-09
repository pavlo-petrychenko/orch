import { UseCase } from "@/core/base/useCase.base.ts";
import type { JsonValue } from "@/core/types/json.typedefs.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import { EventLogRepository } from "@/modules/journal/index.ts";
import type {
  UiActionInput,
  UiActionOutput,
} from "@/modules/ui/schemas/uiAction.schema.ts";

type Outcome = Result<UiActionOutput, OperationError>;

/** `orch ui <verb> ...`: the plain command `target`, run with the same words and the
 * same caller, and its result wrapped for a UI. The plain command stays the one place
 * its rules live; this adds only the JSON envelope and the revision. */
export abstract class UiForwardUseCase extends UseCase<UiActionInput, Outcome> {
  protected abstract readonly verb: string;
  protected abstract readonly target: string;
  private readonly log = this.makeRepository(EventLogRepository);

  async execute(input: UiActionInput): Promise<Outcome> {
    const cli = this.ctx.registry.operations.find(
      (operation) => operation.name === this.target,
    )?.cli;
    if (cli === null || cli === undefined) {
      return err({ code: "internal", message: `${this.target} has no CLI binding` });
    }
    const parsed = cli.parseArgs(input.args);
    if (!parsed.ok) {
      return ok(
        this.envelope({
          ok: false,
          error: {
            code: "invalid_input",
            message: `orch ${cli.usage}: ${parsed.error.message}`,
          },
        }),
      );
    }
    const outcome = await this.ctx.registry.invokeOperation(this.ctx, {
      name: this.target,
      input: parsed.value,
      caller: this.ctx.caller.scope,
      surface: "rpc",
    });
    return ok(this.envelope(outcome));
  }

  protected envelope(outcome: Result<JsonValue, OperationError>): UiActionOutput {
    return {
      ok: outcome.ok,
      verb: this.verb,
      rev: this.log.latestSeq(),
      value: outcome.ok ? outcome.value : null,
      error: outcome.ok ? null : outcome.error,
    };
  }
}

export class UiAnswerUseCase extends UiForwardUseCase {
  protected readonly verb = "answer";
  protected readonly target = "queue.answer";
}

export class UiAllowUseCase extends UiForwardUseCase {
  protected readonly verb = "allow";
  protected readonly target = "queue.allow";
}

export class UiDenyUseCase extends UiForwardUseCase {
  protected readonly verb = "deny";
  protected readonly target = "queue.deny";
}

export class UiKeepUseCase extends UiForwardUseCase {
  protected readonly verb = "keep";
  protected readonly target = "queue.keep";
}

export class UiSnoozeUseCase extends UiForwardUseCase {
  protected readonly verb = "snooze";
  protected readonly target = "queue.snooze";
}

export class UiAskUseCase extends UiForwardUseCase {
  protected readonly verb = "ask";
  protected readonly target = "queue.ask";
}

export class UiResolveUseCase extends UiForwardUseCase {
  protected readonly verb = "resolve";
  protected readonly target = "events.resolve";
}

export class UiNewOrchestratorUseCase extends UiForwardUseCase {
  protected readonly verb = "new-orchestrator";
  protected readonly target = "orchestrators.new";
}

export class UiCloseOrchestratorUseCase extends UiForwardUseCase {
  protected readonly verb = "close-orchestrator";
  protected readonly target = "orchestrators.close";
}
