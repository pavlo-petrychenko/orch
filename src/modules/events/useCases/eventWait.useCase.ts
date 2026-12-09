import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import { WAIT_POLL_MS } from "@/modules/events/constants/events.constants.ts";
import {
  formatAnswerDelivery,
  formatAskDelivery,
  handedBackNext,
} from "@/modules/events/formatters/deliveryText.formatter.ts";
import type {
  EventWaitInput,
  EventWaitOutput,
} from "@/modules/events/schemas/eventWait.schema.ts";
import { EventsService, type Raiser } from "@/modules/events/services/events.service.ts";
import { EventWaitersService } from "@/modules/events/services/eventWaiters.service.ts";
import {
  type Message,
  MessageRepository,
  messageDeliveryText,
  QueueEventRepository,
  type QueueEvent,
} from "@/modules/journal/index.ts";
import { OrchCommandService } from "@/modules/wakes/index.ts";

const MS_PER_SECOND = 1000;

/** Blocks until the person answers, asks something, or the event ends. The answer is the
 * result of this call, so the agent acts on it at once; returning it marks it delivered.
 * A message on the Ask thread ends the wait early, so the agent can reply and wait
 * again. So does a message written to the agent: it is the result, not typed. */
export class EventWaitUseCase extends UseCase<
  EventWaitInput,
  Result<EventWaitOutput, OperationError>
> {
  private readonly events = this.makeService(EventsService);
  private readonly rows = this.makeRepository(QueueEventRepository);
  private readonly notes = this.makeRepository(MessageRepository);
  private readonly waiters = this.makeShared(EventWaitersService);
  private readonly command = this.makeShared(OrchCommandService);

  async execute(input: EventWaitInput): Promise<Result<EventWaitOutput, OperationError>> {
    const raiser = this.events.raiser("orch_event_wait");
    if (!raiser.ok) return raiser;
    const owned = this.events.owned(raiser.value, input.id);
    if (!owned.ok) return owned;
    await this.command.refresh();
    const { clock } = this.gateways;
    const seconds = Math.min(
      input.timeout ?? this.config.events.waitDefaultS,
      this.config.events.waitMaxS,
    );
    return this.waitUntil(
      input.id,
      raiser.value,
      clock.nowMs() + seconds * MS_PER_SECOND,
    );
  }

  /** One look at the event, then a sleep that a write ends early, then the next look. */
  private async waitUntil(
    id: string,
    raiser: Raiser,
    deadline: number,
  ): Promise<Result<EventWaitOutput, OperationError>> {
    const current = this.rows.byId(id);
    if (current === null) return err({ code: "not_found", message: `no event ${id}` });
    const outcome = this.outcomeOf(current, raiser, this.pendingNotes(raiser));
    if (outcome !== null) return ok(outcome);
    const remaining = deadline - this.gateways.clock.nowMs();
    if (remaining <= 0) return ok(this.timeout(current));
    await this.waiters.sleep(id, Math.min(remaining, WAIT_POLL_MS));
    return this.waitUntil(id, raiser, deadline);
  }

  /** What is written to the agent and waits to reach it. The orchestrator hears its
   * agents' words as wakes, so it has none. */
  private pendingNotes(raiser: Raiser): readonly Message[] {
    return raiser.agentId === null ? [] : this.notes.pendingFor(raiser.agentId);
  }

  private outcomeOf(
    event: QueueEvent,
    raiser: Raiser,
    notes: readonly Message[],
  ): EventWaitOutput | null {
    const toward = raiser.agentId === null ? "orchestrator" : "agent";
    const messages: string[] = [];
    let answerView: EventWaitOutput["answer"] = null;
    let state = event.state;
    if (event.state === "answered" && event.answer !== null) {
      messages.push(formatAnswerDelivery(event, this.config.person));
      answerView = event.answer;
      if (event.answer.deliveredAt === null) {
        state = this.events.delivered(event, "wait").state;
      }
    }
    const asks = event.asks.filter(
      (ask) => ask.to === toward && ask.deliveredAt === null,
    );
    if (event.state !== "resolved" && event.state !== "expired") {
      for (const ask of asks) {
        messages.push(
          formatAskDelivery(event, ask, this.command.command(), this.config.person),
        );
        this.events.askDelivered(event, ask.id);
      }
    }
    for (const note of notes) {
      messages.push(messageDeliveryText(note, this.command.command()));
      this.events.noteDelivered(note, "wait");
    }
    if (answerView !== null) {
      return {
        id: event.id,
        status: "answered",
        state,
        answer: answerView,
        asks,
        message: messages.join(" "),
      };
    }
    if (messages.length > 0) {
      return {
        id: event.id,
        status: asks.length === 0 ? "message" : "ask",
        state: event.state,
        answer: null,
        asks,
        message: messages.join(" "),
      };
    }
    return this.finished(event);
  }

  /** A handed-back event is the caller's own work: there is nothing to wait for until it
   * asks the person again. Also an event that ended. */
  private finished(event: QueueEvent): EventWaitOutput | null {
    if (event.state === "handed_back") {
      return {
        id: event.id,
        status: "handed_back",
        state: event.state,
        answer: event.answer,
        asks: [],
        message: `event ${event.id} is handed back to you. ${handedBackNext(this.config.person)}`,
      };
    }
    if (event.state === "resolved") {
      const how =
        event.resolution === null
          ? ""
          : ` by ${event.resolution.by}: ${event.resolution.reason}`;
      return {
        id: event.id,
        status: "resolved",
        state: event.state,
        answer: event.answer,
        asks: [],
        message: `event ${event.id} is resolved${how}. There is nothing more to wait for.`,
      };
    }
    if (event.state === "expired") {
      return {
        id: event.id,
        status: "expired",
        state: event.state,
        answer: null,
        asks: [],
        message: `event ${event.id} expired: ${event.resolution?.reason ?? "it was removed"}. Decide yourself, or raise it again if it still matters.`,
      };
    }
    return null;
  }

  private timeout(event: QueueEvent): EventWaitOutput {
    return {
      id: event.id,
      status: "timeout",
      state: event.state,
      answer: null,
      asks: [],
      message: `no answer yet; event ${event.id} is ${event.state} and stays open. Call orch_event_wait again, or carry on: orch types the answer to you when you are at rest.`,
    };
  }
}
