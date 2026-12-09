import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import type {
  EventAskReplyInput,
  EventAskReplyOutput,
} from "@/modules/events/schemas/eventAskReply.schema.ts";
import { EventsService } from "@/modules/events/services/events.service.ts";

/** The agent's answer to a question the person asked on its event, or the orchestrator's
 * on an event of one of its agents, live or gone. It goes onto the Ask thread; the event
 * stays open, since asking never resolves it. With `working` the caller takes the
 * question as work: the event is handed back to it and leaves the person's queue. */
export class EventAskReplyUseCase extends UseCase<
  EventAskReplyInput,
  Result<EventAskReplyOutput, OperationError>
> {
  private readonly events = this.makeService(EventsService);

  async execute(
    input: EventAskReplyInput,
  ): Promise<Result<EventAskReplyOutput, OperationError>> {
    const raiser = this.events.raiser("orch_event_ask_reply");
    if (!raiser.ok) return raiser;
    const owned = this.events.askable(raiser.value, input.id);
    if (!owned.ok) return owned;
    if (owned.value.asks.every((ask) => ask.to === "person")) {
      return err({
        code: "conflict",
        message: `nobody asked anything on event ${input.id}; there is nothing to reply to`,
      });
    }
    const working = input.working === true;
    const event = owned.value;
    const refusal = working ? this.events.handBackRefusal(event) : null;
    if (refusal !== null) return err(refusal);
    const from = raiser.value.agentId === null ? "orchestrator" : "agent";
    const asked = this.events.ask(event, from, "person", input.text);
    if (!asked.ok) return asked;
    if (!working) {
      return ok({
        id: input.id,
        askId: asked.value.askId,
        note: `${this.config.person.nameAtStart} reads it in the event's Ask thread. The event is still open: keep waiting for the answer.`,
      });
    }
    const back = this.events.handBack(asked.value.event, from);
    if (!back.ok) return back;
    return ok({
      id: input.id,
      askId: asked.value.askId,
      note: `${this.config.person.nameAtStart} reads it in the event's Ask thread. The event is handed back to you and no longer waits on ${this.config.person.name}: do the work, then ask again with orch_event_update, or resolve it.`,
    });
  }
}
