import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import { EventsService } from "@/modules/events/index.ts";
import type { PermissionAnswerInput } from "@/modules/queue/schemas/permissionAnswer.schema.ts";
import type { QueueResult } from "@/modules/queue/schemas/queueResult.schema.ts";

/** `orch allow` and `orch deny`: the answer to an agent's permission prompt. The hook
 * that raised the event is waiting and gives Claude Code the decision; the prompt on
 * screen is not touched. */
export class PermissionAnswerUseCase extends UseCase<
  PermissionAnswerInput,
  Result<QueueResult, OperationError>
> {
  private readonly events = this.makeService(EventsService);

  async execute(
    input: PermissionAnswerInput,
  ): Promise<Result<QueueResult, OperationError>> {
    const acting = this.events.actable(`orch ${input.decision}`, input.id);
    if (!acting.ok) return acting;
    const { event, by } = acting.value;
    if (event.kind !== "permission") {
      return err({
        code: "invalid_input",
        message: `event ${event.id} is a ${event.kind} event, not a permission; answer it with orch answer ${event.id} ...`,
      });
    }
    if (by === "orchestrator") {
      return err({
        code: "forbidden",
        message:
          "a permission is for the user to give; an orchestrator cannot allow its own agents' tools",
      });
    }
    const action = this.actionOf(input);
    const answered = this.events.answer(
      event,
      { action, option: null, text: input.reason ?? null },
      by,
      `queue_${input.decision}`,
    );
    if (!answered.ok) return answered;
    return ok({
      id: event.id,
      state: answered.value.state,
      note: `${action.replace("_", " ")}: the agent's hook gives Claude Code the decision`,
    });
  }

  private actionOf(input: PermissionAnswerInput): "allow" | "allow_always" | "deny" {
    if (input.decision === "deny") return "deny";
    return input.always === true ? "allow_always" : "allow";
  }
}
