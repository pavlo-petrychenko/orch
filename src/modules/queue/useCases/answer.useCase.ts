import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import { EventsService, parseAnswer, parseFreeAnswer } from "@/modules/events/index.ts";
import type { QueueEvent } from "@/modules/journal/index.ts";
import { ORCHESTRATOR_ANSWERS } from "@/modules/queue/constants/queue.constants.ts";
import type { AnswerInput } from "@/modules/queue/schemas/answer.schema.ts";
import type { QueueResult } from "@/modules/queue/schemas/queueResult.schema.ts";

/** `orch answer <event> <option | text>`: the person's answer, or their orchestrator's for the
 * kinds that are not theirs alone to decide. The answer is read against the event, so a
 * word that is no option of it is refused with the ones that are; with `--text` the
 * words are free text for any kind that takes an answer. With `--keep-open` the event is
 * handed back to the agent once the answer reaches it, instead of resolved. */
export class AnswerUseCase extends UseCase<
  AnswerInput,
  Result<QueueResult, OperationError>
> {
  private readonly events = this.makeService(EventsService);

  async execute(input: AnswerInput): Promise<Result<QueueResult, OperationError>> {
    const acting = this.events.actable("orch answer", input.id);
    if (!acting.ok) return acting;
    const { event, by } = acting.value;
    if (by === "orchestrator" && !ORCHESTRATOR_ANSWERS.includes(event.kind)) {
      return err({
        code: "forbidden",
        message: `a ${event.kind} event is for the user to answer; an orchestrator cannot answer it for them`,
      });
    }
    const draft =
      input.free === true
        ? parseFreeAnswer(event, input.text)
        : parseAnswer(event, input.text.split(/\s+/));
    if (!draft.ok) return err({ code: "invalid_input", message: draft.error });
    const answered = this.events.answer(
      event,
      draft.value,
      by,
      "queue_answer",
      input.keepOpen === true,
    );
    if (!answered.ok) return answered;
    return ok({
      id: answered.value.id,
      state: answered.value.state,
      note: this.noteFor(answered.value),
    });
  }

  private noteFor(event: QueueEvent): string {
    if (event.state === "resolved") return "closed";
    if (event.answer?.keepOpen === true) {
      return "handed back once it is delivered: it leaves your queue until it is asked again or resolved";
    }
    if (event.agentId === null) return "the orchestrator gets it";
    return "the agent gets it: in event_wait, else typed when it is at rest, else at its next stop";
  }
}
