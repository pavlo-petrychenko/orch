import { readFile } from "node:fs/promises";

import type { ZodType } from "zod";

import { JsonValueSchema } from "@/core/schemas/json.schema.ts";
import {
  type TelegramApiError,
  TelegramApiErrorSchema,
  TelegramOkReplySchema,
  TelegramSentReplySchema,
  TelegramTokenFileSchema,
  TelegramTokenValueSchema,
  TelegramUpdateIdSchema,
  TelegramUpdatesReplySchema,
} from "@/core/schemas/telegramApi.schema.ts";
import type { JsonRecord, JsonValue } from "@/core/types/json.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";

import {
  HTTP_TOO_MANY_REQUESTS,
  HTTP_UNAUTHORIZED,
  POLL_GRACE_MS,
  SEND_TIMEOUT_MS,
  TELEGRAM_API_BASE,
  TOKEN_PLACEHOLDER,
} from "./telegramHttp.constants.ts";
import type {
  TelegramButton,
  TelegramError,
  TelegramErrorKind,
  TelegramHttp,
  TelegramKeyboard,
  TelegramRawUpdate,
  TelegramSendOptions,
  TelegramSent,
  TelegramTokenSource,
} from "./telegramHttp.typedefs.ts";

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

function failure(
  kind: TelegramErrorKind,
  message: string,
  retryAfterSeconds: number | null = null,
): Result<never, TelegramError> {
  return { ok: false, error: { kind, message, retryAfterSeconds } };
}

function buttonOf(button: TelegramButton): JsonRecord {
  return "url" in button
    ? { text: button.text, url: button.url }
    : { text: button.text, callback_data: button.callbackData };
}

function markupOf(keyboard: TelegramKeyboard): JsonRecord {
  return { inline_keyboard: keyboard.map((row) => row.map(buttonOf)) };
}

/** The real `TelegramHttp` over `fetch`. The token is read on the first send and kept
 * in memory only; a missing token is `not_configured`, never a throw. */
export class TelegramHttpAdapter implements TelegramHttp {
  private token: string | null = null;

  constructor(
    private readonly source: TelegramTokenSource,
    private readonly readEnv: (name: string) => string | undefined,
    private readonly fetchImpl: FetchLike = fetch,
  ) {}

  async sendMessage(
    chatId: string,
    html: string,
    options: TelegramSendOptions = {},
  ): Promise<Result<TelegramSent, TelegramError>> {
    const { keyboard = [], replyTo } = options;
    const plain = {
      chat_id: chatId,
      text: html,
      parse_mode: "HTML",
      disable_web_page_preview: true,
    };
    const asReply =
      replyTo === undefined
        ? plain
        : {
            ...plain,
            reply_parameters: { message_id: replyTo, allow_sending_without_reply: true },
          };
    const sent = await this.call(
      "sendMessage",
      keyboard.length === 0 ? asReply : { ...asReply, reply_markup: markupOf(keyboard) },
      TelegramSentReplySchema,
      AbortSignal.timeout(SEND_TIMEOUT_MS),
    );
    return sent.ok
      ? { ok: true, value: { messageId: sent.value.result.message_id } }
      : sent;
  }

  async editMessage(
    chatId: string,
    messageId: number,
    html: string,
    keyboard: TelegramKeyboard = [],
  ): Promise<Result<null, TelegramError>> {
    const edited = await this.call(
      "editMessageText",
      {
        chat_id: chatId,
        message_id: messageId,
        text: html,
        parse_mode: "HTML",
        disable_web_page_preview: true,
        reply_markup: markupOf(keyboard),
      },
      TelegramOkReplySchema,
      AbortSignal.timeout(SEND_TIMEOUT_MS),
    );
    return edited.ok ? { ok: true, value: null } : edited;
  }

  async getUpdates(
    offset: number | null,
    timeoutS: number,
    signal: AbortSignal,
  ): Promise<Result<readonly TelegramRawUpdate[], TelegramError>> {
    const plain = { timeout: timeoutS, allowed_updates: ["message", "callback_query"] };
    const polled = await this.call(
      "getUpdates",
      offset === null ? plain : { ...plain, offset },
      TelegramUpdatesReplySchema,
      AbortSignal.any([signal, AbortSignal.timeout(timeoutS * 1000 + POLL_GRACE_MS)]),
    );
    if (!polled.ok) return polled;
    const updates = polled.value.result.flatMap((body) => {
      const id = TelegramUpdateIdSchema.safeParse(body);
      return id.success ? [{ updateId: id.data.update_id, body }] : [];
    });
    return { ok: true, value: updates };
  }

  async answerCallbackQuery(
    callbackId: string,
    text: string | null,
  ): Promise<Result<null, TelegramError>> {
    const plain = { callback_query_id: callbackId };
    const answered = await this.call(
      "answerCallbackQuery",
      text === null ? plain : { ...plain, text },
      TelegramOkReplySchema,
      AbortSignal.timeout(SEND_TIMEOUT_MS),
    );
    return answered.ok ? { ok: true, value: null } : answered;
  }

  /** One Bot API call: the failure of any method reads the same way, and a success is
   * whatever `success` accepts. */
  private async call<Reply>(
    method: string,
    body: JsonRecord,
    success: ZodType<Reply>,
    signal: AbortSignal,
  ): Promise<Result<Reply, TelegramError>> {
    const token = await this.loadToken();
    if (!token.ok) return failure("not_configured", token.error);
    try {
      const response = await this.fetchImpl(
        `${TELEGRAM_API_BASE}/bot${token.value}/${method}`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
          signal,
        },
      );
      return await this.readReply(response, success);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      return failure("network", this.scrub(`telegram request failed: ${reason}`));
    }
  }

  private async readReply<Reply>(
    response: Response,
    success: ZodType<Reply>,
  ): Promise<Result<Reply, TelegramError>> {
    let json: JsonValue;
    try {
      json = JsonValueSchema.parse(await response.json());
    } catch {
      return failure("network", `telegram answered ${response.status} with no JSON`);
    }
    const refused = TelegramApiErrorSchema.safeParse(json);
    if (refused.success) return this.refusal(refused.data);
    const reply = success.safeParse(json);
    if (!reply.success) {
      return failure(
        "network",
        `telegram answered ${response.status} with an unknown shape`,
      );
    }
    return { ok: true, value: reply.data };
  }

  private refusal(reply: TelegramApiError): Result<never, TelegramError> {
    const description = this.scrub(reply.description);
    if (reply.error_code === HTTP_TOO_MANY_REQUESTS) {
      const retryAfter = reply.parameters?.retry_after ?? 1;
      return failure("rate_limited", `telegram rate limit: ${description}`, retryAfter);
    }
    if (reply.error_code === HTTP_UNAUTHORIZED) {
      return failure("unauthorized", `telegram refused the token: ${description}`);
    }
    return failure("rejected", `telegram ${reply.error_code}: ${description}`);
  }

  private async loadToken(): Promise<Result<string, string>> {
    if (this.token !== null) return { ok: true, value: this.token };
    const read = await this.readToken();
    if (read.ok) this.token = read.value;
    return read;
  }

  private async readToken(): Promise<Result<string, string>> {
    const { env, file, key } = this.source;
    const fromEnv = env === null ? undefined : this.readEnv(env)?.trim();
    if (fromEnv !== undefined && fromEnv !== "") return { ok: true, value: fromEnv };
    if (file === null) {
      return {
        ok: false,
        error: "no telegram token: set telegram.token_file or telegram.token_env",
      };
    }
    let text: string;
    try {
      text = await readFile(file, "utf-8");
    } catch {
      return { ok: false, error: `cannot read the telegram token file ${file}` };
    }
    const token = key === null ? text.trim() : this.tokenUnderKey(text, key);
    if (token === "") return { ok: false, error: `no telegram token in ${file}` };
    return { ok: true, value: token };
  }

  private tokenUnderKey(text: string, key: string): string {
    try {
      const parsed = TelegramTokenFileSchema.safeParse(JSON.parse(text));
      if (!parsed.success) return "";
      const value = TelegramTokenValueSchema.safeParse(parsed.data[key]);
      return value.success ? value.data.trim() : "";
    } catch {
      return "";
    }
  }

  private scrub(message: string): string {
    return this.token === null
      ? message
      : message.replaceAll(this.token, TOKEN_PLACEHOLDER);
  }
}
