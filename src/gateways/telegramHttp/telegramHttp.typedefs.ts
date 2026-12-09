import type { JsonValue } from "@/core/types/json.typedefs.ts";
import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";

/** `not_configured`: no token could be read from the configured source. */
export type TelegramErrorKind =
  | "rate_limited"
  | "unauthorized"
  | "rejected"
  | "network"
  | "not_configured";

export type TelegramError = {
  readonly kind: TelegramErrorKind;
  readonly message: string;
  /** Set only for `rate_limited`: how long Telegram asked us to wait. */
  readonly retryAfterSeconds: number | null;
};

export type TelegramSent = { readonly messageId: number };

/** Where the bot token comes from: an environment variable, else a file that holds
 * the bare token or, with `key`, a JSON object holding it under that key. */
export type TelegramTokenSource = {
  readonly env: string | null;
  readonly file: AbsPath | null;
  readonly key: string | null;
};

/** One inline button under a message: its label, and either the `callback_data`
 * Telegram sends back when it is pressed (at most 64 bytes, the caller's to keep) or a
 * link it opens. */
export type TelegramButton =
  | { readonly text: string; readonly callbackData: string }
  | { readonly text: string; readonly url: string };

/** The buttons under a message, one inner list per row. */
export type TelegramKeyboard = readonly (readonly TelegramButton[])[];

export type TelegramSendOptions = {
  readonly keyboard?: TelegramKeyboard | undefined;
  /** The message this one answers; Telegram shows it as a reply and the chat's reply
   * thread keeps it. */
  readonly replyTo?: number | undefined;
};

/** One update of `getUpdates`: its id, and the body as Telegram sent it. */
export type TelegramRawUpdate = {
  readonly updateId: number;
  readonly body: JsonValue;
};

/** The Telegram Bot API in HTML parse mode: send, long-poll the bot's updates, and
 * acknowledge a button press. The adapter reads the token itself; no caller ever sees
 * it, and no error message contains it. */
export type TelegramHttp = {
  readonly sendMessage: (
    chatId: string,
    html: string,
    options?: TelegramSendOptions,
  ) => Promise<Result<TelegramSent, TelegramError>>;
  /** Replaces the text of a message orch sent. The keyboard is replaced too: none given
   * removes the buttons. */
  readonly editMessage: (
    chatId: string,
    messageId: number,
    html: string,
    keyboard?: TelegramKeyboard,
  ) => Promise<Result<null, TelegramError>>;
  /** The updates from `offset` on (null: all that wait), in order. Telegram holds the
   * call for up to `timeoutS` seconds when none is waiting. An abort ends the call with
   * a `network` error. */
  readonly getUpdates: (
    offset: number | null,
    timeoutS: number,
    signal: AbortSignal,
  ) => Promise<Result<readonly TelegramRawUpdate[], TelegramError>>;
  /** Ends the spinner on a pressed button; `text` is a short toast, or null for none. */
  readonly answerCallbackQuery: (
    callbackId: string,
    text: string | null,
  ) => Promise<Result<null, TelegramError>>;
};
