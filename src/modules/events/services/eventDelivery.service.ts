import { Service } from "@/core/base/service.base.ts";
import { DELIVERY_RETRY_MS } from "@/modules/events/constants/events.constants.ts";
import {
  formatAnswerDelivery,
  formatAskDelivery,
  formatExpiryDelivery,
} from "@/modules/events/formatters/deliveryText.formatter.ts";
import { EventsService } from "@/modules/events/services/events.service.ts";
import { EventWaitersService } from "@/modules/events/services/eventWaiters.service.ts";
import {
  AgentRepository,
  DeliverMessagePayloadSchema,
  isFinal,
  isFinalEvent,
  type Message,
  MessageRepository,
  messageDeliveryText,
  ProjectionsRepository,
  QueueEventRepository,
  type QueueEvent,
} from "@/modules/journal/index.ts";
import { OutboxRepository } from "@/modules/outbox/index.ts";
import type {
  ChannelHandler,
  ChannelOutcome,
  OutboxRow,
} from "@/modules/outbox/index.ts";
import {
  AtRestService,
  DeferralAlarmService,
  OrchCommandService,
  SentTextsService,
} from "@/modules/wakes/index.ts";

/** One thing waiting to reach its recipient: what the person said about an event, or a
 * message or notice an agent or orch itself wrote. */
type Delivery =
  | {
      readonly kind: "answer" | "ask" | "expired";
      readonly at: number;
      readonly event: QueueEvent;
      readonly askId: string | null;
      readonly text: string;
    }
  | {
      readonly kind: "note";
      readonly at: number;
      readonly note: Message;
      readonly text: string;
    };

type Recipient = { readonly terminalId: string | null };

const CHANNEL = "deliver_message";
const AGENT_PREFIX = "agent:";
const ORCH_PREFIX = "orch:";

/** Gets the person's answers and Ask messages to whoever raised the event, and the messages
 * and notices written to an agent, in the order that disturbs it least: `event_wait`
 * takes them itself; else orch types them when the terminal is at rest (the
 * `deliver_message` outbox channel); else they are handed over as the reason of the next
 * Stop (`takeForStop`). */
export class EventDeliveryService extends Service implements ChannelHandler {
  private readonly events = this.makeRepository(QueueEventRepository);
  private readonly outbox = this.makeRepository(OutboxRepository);
  private readonly agents = this.makeRepository(AgentRepository);
  private readonly projections = this.makeRepository(ProjectionsRepository);
  private readonly notes = this.makeRepository(MessageRepository);
  private readonly eventsService = this.makeService(EventsService);
  private readonly waiters = this.makeShared(EventWaitersService);
  private readonly sentTexts = this.makeShared(SentTextsService);
  private readonly atRest = this.makeService(AtRestService);
  private readonly alarm = this.makeShared(DeferralAlarmService);
  private readonly command = this.makeShared(OrchCommandService);

  async deliver(rows: readonly OutboxRow[]): Promise<ChannelOutcome> {
    const { clock, herdrCore, logger } = this.gateways;
    const target = rows[0]?.target ?? "";
    const recipient = this.recipient(target);
    if (recipient === null) {
      this.rerouteAsksOf(rows);
      return { kind: "drop", reason: "its recipient is gone" };
    }
    await this.command.refresh();
    const messages = this.pendingIn(target, this.eventsOf(rows), this.notesOf(rows));
    if (messages.length === 0) {
      return { kind: "drop", reason: "nothing is waiting to be delivered" };
    }
    const soon: ChannelOutcome = {
      kind: "defer",
      untilMs: clock.nowMs() + DELIVERY_RETRY_MS,
    };
    if (messages.some((message) => this.inWait(message, target))) return soon;
    const rest = await this.atRest.check(recipient.terminalId);
    if (rest.kind === "unreachable") {
      return { kind: "retry", error: rest.error, notBeforeMs: null };
    }
    if (rest.kind === "busy") return this.alarm.defer(rows, rest.reason);

    const { terminalId } = rest;
    const text = messages.map((message) => message.text).join(" ");
    this.sentTexts.record(terminalId, text);
    const sent = await herdrCore.terminalSend(terminalId, text);
    if (!sent.ok) {
      return sent.error.kind === "status_mismatch"
        ? this.alarm.defer(rows, `Herdr refused to type: ${sent.error.message}`)
        : { kind: "retry", error: sent.error.message, notBeforeMs: null };
    }
    for (const message of messages) this.markDelivered(message, "typed");
    logger.info(`events: typed ${messages.length} message(s) to ${terminalId}`);
    return { kind: "sent" };
  }

  /** What is waiting for `target` as its turn ends, as one block reason, marked
   * delivered; null when nothing waits. The rows it takes are closed, so the outbox
   * does not type them again. */
  takeForStop(target: string): string | null {
    const rows = this.outbox.pending(CHANNEL, target);
    if (rows.length === 0) return null;
    const messages = this.pendingIn(target, this.eventsOf(rows), this.notesOf(rows));
    const now = this.gateways.clock.nowMs();
    for (const row of rows) this.outbox.markSent(row.id, now);
    if (messages.length === 0) return null;
    for (const message of messages) this.markDelivered(message, "stop");
    return messages.map((message) => message.text).join(" ");
  }

  /** What the rows would have typed to an agent that is gone: its unread Asks go to the
   * orchestrator instead, so a question of the person's is not lost with the terminal. */
  private rerouteAsksOf(rows: readonly OutboxRow[]): void {
    for (const event of this.eventsOf(rows)) {
      for (const ask of event.asks) {
        if (ask.to === "agent" && ask.deliveredAt === null) {
          this.eventsService.routeAskIfOwnerGone(event, ask.id);
        }
      }
    }
  }

  private markDelivered(message: Delivery, via: "typed" | "stop"): void {
    if (message.kind === "note") {
      this.eventsService.noteDelivered(message.note, via);
      return;
    }
    const current = this.events.byId(message.event.id);
    if (current === null) return;
    if (message.kind === "answer") this.eventsService.delivered(current, via);
    else if (message.kind === "ask" && message.askId !== null) {
      this.eventsService.askDelivered(current, message.askId);
    } else this.eventsService.releaseAgent(current);
  }

  private recipient(target: string): Recipient | null {
    if (target.startsWith(AGENT_PREFIX)) {
      const agent = this.agents.byId(target.slice(AGENT_PREFIX.length));
      if (agent === null || isFinal(agent.state) || agent.state === "lost") return null;
      return { terminalId: agent.terminalId };
    }
    if (target.startsWith(ORCH_PREFIX)) {
      const orchestrator = this.projections.orchestratorById(
        target.slice(ORCH_PREFIX.length),
      );
      return orchestrator === null ? null : { terminalId: orchestrator.terminalId };
    }
    return null;
  }

  private eventsOf(rows: readonly OutboxRow[]): readonly QueueEvent[] {
    const ids = rows.flatMap((row) => {
      const payload = DeliverMessagePayloadSchema.safeParse(row.payload);
      return payload.success && payload.data.kind === "event"
        ? [payload.data.eventId]
        : [];
    });
    return [...new Set(ids)].flatMap((id) => {
      const found = this.events.byId(id);
      return found === null ? [] : [found];
    });
  }

  /** The messages the rows name that still wait for their recipient. */
  private notesOf(rows: readonly OutboxRow[]): readonly Message[] {
    const ids = rows.flatMap((row) => {
      const payload = DeliverMessagePayloadSchema.safeParse(row.payload);
      return payload.success && payload.data.kind === "message"
        ? [payload.data.messageId]
        : [];
    });
    return [...new Set(ids)].flatMap((id) => {
      const found = this.notes.byId(id);
      return found === null || found.deliveredAt !== null ? [] : [found];
    });
  }

  /** Whether someone blocks in `event_wait` for what this would deliver: the wait
   * returns it, so typing it too would say it twice. A message is for the agent, so any
   * wait of the agent takes it. */
  private inWait(message: Delivery, target: string): boolean {
    if (message.kind !== "note") return this.waiters.isWaiting(message.event.id);
    return this.events
      .liveOfAgent(target.slice(AGENT_PREFIX.length))
      .some((event) => this.waiters.isWaiting(event.id));
  }

  private pendingIn(
    target: string,
    events: readonly QueueEvent[],
    notes: readonly Message[],
  ): readonly Delivery[] {
    const toward = target.startsWith(AGENT_PREFIX) ? "agent" : "orchestrator";
    const sorted = events.toSorted((left, right) => left.createdAt - right.createdAt);
    const fromEvents = sorted.flatMap((event) => this.messagesOf(event, toward));
    const fromNotes = notes.map((note): Delivery => ({
      kind: "note",
      at: note.createdAt,
      note,
      text: messageDeliveryText(note, this.command.command()),
    }));
    return [...fromEvents, ...fromNotes].toSorted((left, right) => left.at - right.at);
  }

  private messagesOf(
    event: QueueEvent,
    toward: "agent" | "orchestrator",
  ): readonly Delivery[] {
    const messages: Delivery[] = [];
    if (event.state === "answered" && event.answer?.deliveredAt === null) {
      messages.push({
        kind: "answer",
        at: event.createdAt,
        event,
        askId: null,
        text: formatAnswerDelivery(event, this.config.person),
      });
    }
    if (event.state === "expired" && event.resolution?.by === "timer") {
      messages.push({
        kind: "expired",
        at: event.createdAt,
        event,
        askId: null,
        text: formatExpiryDelivery(event, this.config.person),
      });
    }
    if (isFinalEvent(event)) return messages;
    for (const ask of event.asks) {
      if (ask.to === toward && ask.deliveredAt === null) {
        messages.push({
          kind: "ask",
          at: event.createdAt,
          event,
          askId: ask.id,
          text: formatAskDelivery(event, ask, this.command.command(), this.config.person),
        });
      }
    }
    return messages;
  }
}
