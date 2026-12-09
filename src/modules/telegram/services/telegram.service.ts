import { Service } from "@/core/base/service.base.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import type {
  TelegramKeyboard,
  TelegramSendOptions,
  TelegramSent,
} from "@/gateways/telegramHttp/telegramHttp.typedefs.ts";
import { TelegramMessageRepository } from "@/modules/telegram/repositories/telegramMessage.repository.ts";
import { RateLimiterService } from "@/modules/telegram/services/rateLimiter.service.ts";
import type {
  TelegramMessage,
  TelegramSendError,
} from "@/modules/telegram/types/telegram.typedefs.ts";

/** What a sent message is about, kept so a reply to it can be read. */
export type MessageAbout = Pick<
  TelegramMessage,
  "kind" | "eventId" | "orchestratorId"
> & {
  readonly detail?: string | null;
};

export type SendOptions = TelegramSendOptions & {
  readonly about?: MessageAbout | undefined;
};

/** Sends one HTML message to the configured chat, inside the rate limit, with inline
 * buttons and as a reply when asked. It never waits: a throttled send returns how long to
 * wait, so the outbox can defer the row. A message sent `about` something is recorded
 * under its Telegram id. One shared instance holds the limit for every sender. */
export class TelegramService extends Service {
  private readonly limiter = this.makeService(RateLimiterService);
  private readonly messages = this.makeRepository(TelegramMessageRepository);

  async send(
    html: string,
    options: SendOptions = {},
  ): Promise<Result<TelegramSent, TelegramSendError>> {
    const chatId = this.config.telegram.chatId;
    if (chatId === null) {
      return {
        ok: false,
        error: { kind: "no_chat", message: "telegram.chat_id is not set in config.toml" },
      };
    }
    const waitMs = this.limiter.waitMs();
    if (waitMs > 0) {
      return {
        ok: false,
        error: { kind: "throttled", message: `rate limit: wait ${waitMs}ms`, waitMs },
      };
    }
    this.limiter.recordSend();
    const { about, ...sending } = options;
    const sent = await this.gateways.telegramHttp.sendMessage(chatId, html, sending);
    if (!sent.ok && sent.error.kind === "rate_limited") {
      this.limiter.blockFor(sent.error.retryAfterSeconds ?? 1);
    }
    if (sent.ok && about !== undefined) {
      this.messages.record({
        ...about,
        detail: about.detail ?? null,
        messageId: sent.value.messageId,
        html,
        createdAt: this.gateways.clock.nowMs(),
      });
    }
    return sent;
  }

  /** Replaces a sent message's text and buttons (none: the buttons go). Best effort: a
   * failure is logged, since the answer it reports is in already. */
  async edit(
    messageId: number,
    html: string,
    keyboard: TelegramKeyboard = [],
  ): Promise<void> {
    const chatId = this.config.telegram.chatId;
    if (chatId === null) return;
    const edited = await this.gateways.telegramHttp.editMessage(
      chatId,
      messageId,
      html,
      keyboard,
    );
    if (!edited.ok) {
      this.gateways.logger.warn(
        `telegram: could not edit a message: ${edited.error.message}`,
      );
      return;
    }
    this.messages.setHtml(messageId, html);
  }
}
