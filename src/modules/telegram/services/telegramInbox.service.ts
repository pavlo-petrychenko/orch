import { Service } from "@/core/base/service.base.ts";
import type { CallerIdentity } from "@/core/types/context.typedefs.ts";
import type { JsonValue } from "@/core/types/json.typedefs.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import type { TelegramKeyboard } from "@/gateways/telegramHttp/telegramHttp.typedefs.ts";
import { EventsService } from "@/modules/events/index.ts";
import { QueueEventRepository } from "@/modules/journal/index.ts";
import type { QueueEvent } from "@/modules/journal/index.ts";
import { AgentMessagingService } from "@/modules/messaging/index.ts";
import {
  CONFIRM_MAX_WAIT_MS,
  KEEP_OPEN_CALLBACK,
  KEEP_OPEN_FOLLOW_UP,
  KEEP_OPEN_LABEL,
  KEEP_OPEN_WINDOW_MS,
  KIND_BUTTONS,
  TOAST_CHARS,
} from "@/modules/telegram/constants/telegram.constants.ts";
import {
  clipText,
  formatAnswered,
  formatAsked,
  formatChose,
  formatKeptOpen,
  formatNotChosen,
  formatRefused,
  formatToldOrchestrator,
} from "@/modules/telegram/formatters/replyOutcome.formatter.ts";
import { TelegramMessageRepository } from "@/modules/telegram/repositories/telegramMessage.repository.ts";
import {
  type TelegramUpdate,
  TelegramUpdateSchema,
} from "@/modules/telegram/schemas/telegramUpdate.schema.ts";
import {
  type MessageAbout,
  type SendOptions,
  TelegramService,
} from "@/modules/telegram/services/telegram.service.ts";
import {
  readTelegramReply,
  type TelegramReply,
} from "@/modules/telegram/utils/telegramReply.utils.ts";

type Reply<Kind extends TelegramReply["kind"]> = Extract<TelegramReply, { kind: Kind }>;

const ANSWER_OPERATION = "queue.answer";
const ASK_OPERATION = "queue.ask";

/** The person's own caller: no terminal, so orch reads it as the person at a plain shell,
 * whatever terminal the daemon itself was started from. */
const PERSON_CALLER: CallerIdentity = { scope: "person", terminalId: null };

const KEEP_OPEN_KEYBOARD: TelegramKeyboard = [
  [{ text: KEEP_OPEN_LABEL, callbackData: KEEP_OPEN_CALLBACK }],
];

/** What a button shows for the key it answers with: an action's label, else the key. */
function choiceOf(key: string): string {
  const found = Object.values(KIND_BUTTONS)
    .flat()
    .find((button) => button.key === key);
  return found?.label ?? key;
}

/** Applies one update from the bot. Typed words answer the event whose message they
 * reply to, continue its Ask thread, or go to an orchestrator; a pressed button answers
 * with its option or turns an answer into keep-open. Every outcome is said back: a short
 * line as a reply to their words, or an edit of the message whose button the person pressed. An
 * update that is not for orch is ignored. Never throws: one bad update must not hold the
 * others. */
export class TelegramInboxService extends Service {
  private readonly telegram = this.makeShared(TelegramService);
  private readonly messages = this.makeRepository(TelegramMessageRepository);
  private readonly events = this.makeRepository(QueueEventRepository);
  private readonly eventsService = this.makeService(EventsService);
  private readonly messaging = this.makeService(AgentMessagingService);

  /** True when something went in that a delivery may now follow. */
  async apply(body: JsonValue): Promise<boolean> {
    const chatId = this.config.telegram.chatId;
    const update = TelegramUpdateSchema.safeParse(body);
    if (chatId === null || !update.success) {
      this.gateways.logger.debug("telegram: skipped an update orch cannot read");
      return false;
    }
    try {
      return await this.applyUpdate(update.data, chatId);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.gateways.logger.error(`telegram: an update failed: ${reason}`);
      return false;
    }
  }

  private async applyUpdate(update: TelegramUpdate, chatId: string): Promise<boolean> {
    const reply = readTelegramReply(update, chatId, (id) => this.messages.byId(id));
    switch (reply.kind) {
      case "ignore":
        this.gateways.logger.debug(`telegram: ignored an update: ${reply.reason}`);
        return false;
      case "note":
        await this.toast(reply.callbackId, reply.message);
        return false;
      case "refuse":
        await this.refuse(reply);
        return false;
      case "answer":
        return this.answer(reply);
      case "ask":
        return this.ask(reply);
      case "tell":
        return this.tell(reply);
      case "keepOpen":
        return this.keepOpen(reply);
    }
  }

  private async refuse(reply: Reply<"refuse">): Promise<void> {
    if (reply.callbackId !== null) await this.toast(reply.callbackId, reply.message);
    if (reply.messageId !== null) {
      await this.post(formatRefused(reply.message), reply.messageId);
    }
  }

  private async answer(reply: Reply<"answer">): Promise<boolean> {
    const outcome = await this.run(ANSWER_OPERATION, {
      id: reply.eventId,
      text: reply.text,
      free: reply.free,
      keepOpen: reply.keepOpen,
    });
    if (reply.callbackId !== null) return this.answeredByButton(reply, outcome);
    if (!outcome.ok) {
      await this.post(formatRefused(outcome.error.message), reply.messageId);
      return false;
    }
    await this.post(
      formatAnswered(reply.text, reply.keepOpen),
      reply.messageId,
      this.aboutEvent("confirm", reply.eventId, reply.text),
      reply.keepOpen ? [] : KEEP_OPEN_KEYBOARD,
    );
    return true;
  }

  /** A pressed option: the message loses its buttons and says what was chosen, or why it
   * could not be. A message orch has no text for (sent before it kept them) gets a line
   * instead. */
  private async answeredByButton(
    reply: Reply<"answer">,
    outcome: Result<unknown, OperationError>,
  ): Promise<boolean> {
    const chose = choiceOf(reply.text);
    const toast = outcome.ok ? `answered: ${chose}` : outcome.error.message;
    if (reply.callbackId !== null) await this.toast(reply.callbackId, toast);
    const sent = this.messages.byId(reply.messageId);
    if (sent !== null) {
      await this.telegram.edit(
        reply.messageId,
        outcome.ok
          ? formatChose(sent.html, chose)
          : formatNotChosen(sent.html, outcome.error.message),
      );
    } else {
      await this.post(
        outcome.ok ? formatAnswered(chose, false) : formatRefused(outcome.error.message),
        reply.messageId,
      );
    }
    return outcome.ok;
  }

  private async ask(reply: Reply<"ask">): Promise<boolean> {
    const outcome = await this.run(ASK_OPERATION, {
      id: reply.eventId,
      text: reply.text,
    });
    if (!outcome.ok) {
      await this.post(formatRefused(outcome.error.message), reply.messageId);
      return false;
    }
    await this.post(
      formatAsked(reply.text),
      reply.messageId,
      this.aboutEvent("ask", reply.eventId, null),
    );
    return true;
  }

  private async tell(reply: Reply<"tell">): Promise<boolean> {
    const sent = this.messaging.sendFromPerson(reply.orchestratorId, null, reply.text);
    if (!sent.ok) {
      await this.post(formatRefused(sent.error.message), reply.messageId);
      return false;
    }
    await this.post(formatToldOrchestrator(sent.value.to, reply.text), reply.messageId, {
      kind: "system",
      eventId: null,
      orchestratorId: reply.orchestratorId,
    });
    return true;
  }

  /** The button under "Answered": the answer becomes work for the agent. Before it was
   * delivered the answer itself is changed; after, the agent is told in a message. */
  private async keepOpen(reply: Reply<"keepOpen">): Promise<boolean> {
    const confirmation = this.messages.byId(reply.messageId);
    const event =
      confirmation?.eventId == null ? null : this.events.byId(confirmation.eventId);
    if (confirmation === null || event === null) {
      await this.toast(reply.callbackId, "orch does not know this button");
      return false;
    }
    const text = confirmation.detail ?? "";
    const settle = async (toast: string, html: string | null): Promise<void> => {
      await this.toast(reply.callbackId, toast);
      await this.telegram.edit(reply.messageId, html ?? confirmation.html);
    };
    if (this.gateways.clock.nowMs() - confirmation.createdAt > KEEP_OPEN_WINDOW_MS) {
      await settle("too late: this button works for 10 minutes", null);
      return false;
    }
    if (event.state === "handed_back" || event.answer?.keepOpen === true) {
      await settle("already kept open", formatKeptOpen(text, false));
      return false;
    }
    if (event.state === "answered" && event.answer?.deliveredAt === null) {
      this.eventsService.keepAnswerOpen(event);
      await settle("kept open", formatKeptOpen(text, false));
      return true;
    }
    const told = this.followUp(event);
    if (!told.ok) {
      await settle(told.error.message, null);
      return false;
    }
    await settle("the agent is told to keep it open", formatKeptOpen(text, true));
    return true;
  }

  /** The words to an agent that already took the answer for the end of the event: to the
   * agent, or to the orchestrator when no agent is left. */
  private followUp(event: QueueEvent): Result<unknown, OperationError> {
    const text = `${KEEP_OPEN_FOLLOW_UP}: ${event.title}`;
    const toAgent = this.messaging.sendFromPerson(
      event.orchestratorId,
      event.agentId,
      text,
    );
    return toAgent.ok || event.agentId === null
      ? toAgent
      : this.messaging.sendFromPerson(event.orchestratorId, null, text);
  }

  private run(
    name: string,
    input: Record<string, JsonValue>,
  ): Promise<Result<unknown, OperationError>> {
    return this.ctx.registry.invokeOperation(
      { ...this.ctx, caller: PERSON_CALLER },
      { name, input, caller: PERSON_CALLER.scope, surface: "rpc" },
    );
  }

  private aboutEvent(
    kind: MessageAbout["kind"],
    eventId: string,
    detail: string | null,
  ): MessageAbout {
    return {
      kind,
      eventId,
      orchestratorId: this.events.byId(eventId)?.orchestratorId ?? null,
      detail,
    };
  }

  /** The toast ends the spinner of a pressed button. Best effort: the answer is in. */
  private async toast(callbackId: string, text: string): Promise<void> {
    const acknowledged = await this.gateways.telegramHttp.answerCallbackQuery(
      callbackId,
      clipText(text, TOAST_CHARS),
    );
    if (!acknowledged.ok) {
      this.gateways.logger.warn(`telegram: ${acknowledged.error.message}`);
    }
  }

  /** One retry when the local rate limit holds the line back for a moment. */
  private async post(
    html: string,
    replyTo: number,
    about?: MessageAbout,
    keyboard: TelegramKeyboard = [],
  ): Promise<void> {
    const options: SendOptions = { replyTo, keyboard, about };
    let sent = await this.telegram.send(html, options);
    if (
      !sent.ok &&
      sent.error.kind === "throttled" &&
      sent.error.waitMs <= CONFIRM_MAX_WAIT_MS
    ) {
      await this.gateways.clock.sleepMs(sent.error.waitMs, new AbortController().signal);
      sent = await this.telegram.send(html, options);
    }
    if (!sent.ok) {
      this.gateways.logger.warn(
        `telegram: could not post a reply: ${sent.error.message}`,
      );
    }
  }
}
