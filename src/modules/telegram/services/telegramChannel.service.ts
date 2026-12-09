import { Service } from "@/core/base/service.base.ts";
import { contextOf, optionsOfEvent } from "@/modules/events/index.ts";
import {
  AgentRepository,
  isAnswerable,
  ProjectionsRepository,
  QueueEventRepository,
  TelegramPayloadSchema,
} from "@/modules/journal/index.ts";
import type { TelegramPayload } from "@/modules/journal/index.ts";
import type {
  ChannelHandler,
  ChannelOutcome,
  ChannelResult,
  OutboxRow,
} from "@/modules/outbox/index.ts";
import { ONE_SECOND_MS } from "@/modules/telegram/constants/telegram.constants.ts";
import { formatAgentText } from "@/modules/telegram/formatters/agentText.formatter.ts";
import { formatDigest } from "@/modules/telegram/formatters/digest.formatter.ts";
import {
  formatEventMessage,
  sourceLine,
} from "@/modules/telegram/formatters/eventPing.formatter.ts";
import { formatNotAnswering } from "@/modules/telegram/formatters/notAnswering.formatter.ts";
import { formatOrchestratorLost } from "@/modules/telegram/formatters/orchestratorLost.formatter.ts";
import { TelegramMessageRepository } from "@/modules/telegram/repositories/telegramMessage.repository.ts";
import {
  type SendOptions,
  TelegramService,
} from "@/modules/telegram/services/telegram.service.ts";
import { eventKeyboard } from "@/modules/telegram/utils/eventKeyboard.utils.ts";

type EventPing = Extract<TelegramPayload, { kind: "event_ping" }>;
type AskReply = Extract<TelegramPayload, { kind: "ask_reply" }>;

/** The orchestrator an event came from, and its agent when one raised it. */
type Source = { readonly orchestrator: string; readonly agent: string | null };

function sourceLabel(source: Source): string {
  return sourceLine(source.orchestrator, source.agent);
}

/** How long a row waits after the rows before it were held back. */
function holdUntil(outcome: ChannelOutcome | undefined, now: number): number | null {
  if (outcome?.kind === "defer") return outcome.untilMs;
  if (outcome?.kind === "retry") return outcome.notBeforeMs ?? now + ONE_SECOND_MS;
  return null;
}

/** The `telegram` outbox channel. Every row is one message of its own, sent in order, so
 * a reply to it always names one event or one orchestrator; the message id is kept for
 * that. A message about an event carries its buttons. A 429 or a network error is
 * retried with backoff, and the rows after it wait; a missing chat or token, or a
 * refusal, fails at once, since retrying cannot fix it. */
export class TelegramChannelService extends Service implements ChannelHandler {
  private readonly telegram = this.makeShared(TelegramService);
  private readonly events = this.makeRepository(QueueEventRepository);
  private readonly agents = this.makeRepository(AgentRepository);
  private readonly projections = this.makeRepository(ProjectionsRepository);
  private readonly messages = this.makeRepository(TelegramMessageRepository);

  async deliver(rows: readonly OutboxRow[]): Promise<ChannelResult> {
    const now = this.gateways.clock.nowMs();
    const outcomes = await rows.reduce<Promise<readonly ChannelOutcome[]>>(
      async (previous, row) => {
        const done = await previous;
        const held = holdUntil(done.at(-1), now);
        const outcome: ChannelOutcome =
          held === null
            ? await this.deliverRow(row, now)
            : { kind: "defer", untilMs: held };
        return [...done, outcome];
      },
      Promise.resolve([]),
    );
    return { kind: "each", outcomes };
  }

  private async deliverRow(row: OutboxRow, now: number): Promise<ChannelOutcome> {
    const payload = TelegramPayloadSchema.safeParse(row.payload);
    if (!payload.success) {
      return { kind: "fail", error: "no telegram payload could be read" };
    }
    const message = this.messageOf(payload.data, now);
    if ("drop" in message) return { kind: "drop", reason: message.drop };
    const sent = await this.telegram.send(message.html, message.options);
    if (sent.ok) {
      this.gateways.logger.info(`telegram: sent message ${sent.value.messageId}`);
      return { kind: "sent" };
    }
    const { error } = sent;
    switch (error.kind) {
      case "throttled":
        return { kind: "defer", untilMs: now + error.waitMs };
      case "rate_limited":
        return {
          kind: "retry",
          error: error.message,
          notBeforeMs: now + (error.retryAfterSeconds ?? 1) * ONE_SECOND_MS,
        };
      case "network":
        return { kind: "retry", error: error.message, notBeforeMs: null };
      case "no_chat":
      case "not_configured":
      case "unauthorized":
      case "rejected":
        return { kind: "fail", error: error.message };
    }
  }

  /** The text and the send options of one row, or why it needs no message. */
  private messageOf(
    payload: TelegramPayload,
    now: number,
  ): { html: string; options: SendOptions } | { drop: string } {
    switch (payload.kind) {
      case "not_answering":
        return {
          html: formatNotAnswering(payload, now),
          options: {
            about: {
              kind: "system",
              eventId: null,
              orchestratorId: payload.orchestratorId,
            },
          },
        };
      case "orchestrator_lost":
        return {
          html: formatOrchestratorLost(payload),
          options: {
            about: {
              kind: "system",
              eventId: null,
              orchestratorId: payload.orchestratorId,
            },
          },
        };
      case "event_ping":
        return this.pingOf(payload, now);
      case "ask_reply":
        return this.askReplyOf(payload);
      case "digest":
        return {
          html: formatDigest(
            payload,
            (item) => sourceLabel(this.sourceOf(item.orchestratorId, item.agentId)),
            now,
          ),
          options: { about: { kind: "system", eventId: null, orchestratorId: null } },
        };
    }
  }

  /** A ping for an event that is no longer open says nothing: the person already knows. */
  private pingOf(
    payload: EventPing,
    now: number,
  ): { html: string; options: SendOptions } | { drop: string } {
    const event = this.events.byId(payload.eventId);
    if (event?.state !== "open") return { drop: "the event was answered" };
    const source = this.sourceOf(event.orchestratorId, event.agentId);
    const keyboard = eventKeyboard(event);
    return {
      html: formatEventMessage({
        eventId: event.id,
        eventKind: event.kind,
        priority: event.priority,
        title: event.title,
        context: contextOf(event),
        orchestrator: source.orchestrator,
        agent: source.agent,
        waitedMs: now - event.createdAt,
        repeat: payload.pingNo > 1,
        options: optionsOfEvent(event).map((option) => ({
          key: option.key,
          label: option.label,
          rec: option.rec,
        })),
      }),
      options: {
        keyboard,
        about: { kind: "event", eventId: event.id, orchestratorId: event.orchestratorId },
      },
    };
  }

  /** What an agent or an orchestrator wrote on an event's Ask thread, as a reply to the
   * event's message; none when the event never reached the chat. */
  private askReplyOf(
    payload: AskReply,
  ): { html: string; options: SendOptions } | { drop: string } {
    const event = this.events.byId(payload.eventId);
    const ask = event?.asks.find((candidate) => candidate.id === payload.askId);
    if (event === null || ask === undefined || this.config.telegram.chatId === null) {
      return { drop: "no telegram chat, or the event is gone" };
    }
    const anchor = this.messages.latestOfEvent(event.id, "event");
    if (anchor === null) return { drop: "the event was never sent to telegram" };
    const source = this.sourceOf(event.orchestratorId, event.agentId);
    const from = ask.from === "agent" ? sourceLabel(source) : source.orchestrator;
    const keyboard = isAnswerable(event) ? eventKeyboard(event) : [];
    return {
      html: formatAgentText(from, ask.text, keyboard.length > 0),
      options: {
        keyboard,
        replyTo: anchor.messageId,
        about: { kind: "ask", eventId: event.id, orchestratorId: event.orchestratorId },
      },
    };
  }

  private sourceOf(orchestratorId: string, agentId: string | null): Source {
    const orchestrator =
      this.projections.orchestratorById(orchestratorId)?.name ?? orchestratorId;
    const agent = agentId === null ? null : (this.agents.byId(agentId)?.name ?? agentId);
    return { orchestrator, agent };
  }
}
