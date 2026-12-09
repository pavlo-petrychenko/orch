import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import { EventsService } from "@/modules/events/index.ts";
import type { AskInput } from "@/modules/queue/schemas/ask.schema.ts";
import type { QueueResult } from "@/modules/queue/schemas/queueResult.schema.ts";

/** `orch ask <event> "<text>"`: a question on an event, to the agent that raised it, or
 * to the orchestrator when no agent did. Asking never resolves the event: the answer
 * comes back on the Ask thread and the event waits as before, unless `--hand-back` says
 * the question is work first: then it leaves the queue until it is asked again. */
export class AskUseCase extends UseCase<AskInput, Result<QueueResult, OperationError>> {
  private readonly events = this.makeService(EventsService);

  async execute(input: AskInput): Promise<Result<QueueResult, OperationError>> {
    const acting = this.events.actable("orch ask", input.id);
    if (!acting.ok) return acting;
    const { event, by } = acting.value;
    const to = event.agentId === null ? "orchestrator" : "agent";
    if (by === "orchestrator" && to === "orchestrator") {
      return err({
        code: "invalid_input",
        message: `event ${event.id} is your own; there is no one else to ask`,
      });
    }
    const handBack = input.handBack === true;
    const refusal = handBack ? this.events.handBackRefusal(event) : null;
    if (refusal !== null) return err(refusal);
    const asked = this.events.ask(event, by, to, input.text);
    if (!asked.ok) return asked;
    const whom = to === "agent" ? "the agent" : "the orchestrator";
    if (!handBack) {
      return ok({
        id: event.id,
        state: asked.value.event.state,
        note: `asked ${whom} (${asked.value.askId}); the event stays open`,
      });
    }
    const back = this.events.handBack(asked.value.event, by);
    if (!back.ok) return back;
    return ok({
      id: event.id,
      state: back.value.state,
      note: `asked ${whom} (${asked.value.askId}) and handed it back: it leaves your queue until it is asked again`,
    });
  }
}
