import {
  KEEP_OPEN_CALLBACK,
  NEEDS_WORDS_KEY,
} from "@/modules/telegram/constants/telegram.constants.ts";
import type { TelegramUpdate } from "@/modules/telegram/schemas/telegramUpdate.schema.ts";
import type { TelegramMessage } from "@/modules/telegram/types/telegram.typedefs.ts";

/** What one Telegram update means for orch. `messageId` is the message to answer as a
 * reply (the person's own words) or, for a button, the message it sits under.
 * - `answer`: The person answers one event. `free` is true for typed words (they go as they
 *   are, like `orch answer --text`), false for an option button (`text` is the key).
 *   `keepOpen` is true when the words began with `keep open:`, which hands the event back.
 * - `ask`: their words continue the Ask thread of an event; they never answer it.
 * - `tell`: their words go to an orchestrator.
 * - `keepOpen`: the button that turns an answer into keep-open.
 * - `note`: a button that only says what to do next, as a toast.
 * - `refuse`: the person wrote to orch, but orch cannot tell where it goes; `message` says why.
 * - `ignore`: not for orch (another chat, no text, a button orch did not make). */
export type TelegramReply =
  | {
      readonly kind: "answer";
      readonly eventId: string;
      readonly text: string;
      readonly free: boolean;
      readonly keepOpen: boolean;
      readonly callbackId: string | null;
      readonly messageId: number;
    }
  | {
      readonly kind: "ask";
      readonly eventId: string;
      readonly text: string;
      readonly messageId: number;
    }
  | {
      readonly kind: "tell";
      readonly orchestratorId: string;
      readonly text: string;
      readonly messageId: number;
    }
  | {
      readonly kind: "keepOpen";
      readonly callbackId: string;
      readonly messageId: number;
    }
  | {
      readonly kind: "note";
      readonly callbackId: string;
      readonly message: string;
    }
  | {
      readonly kind: "refuse";
      readonly message: string;
      readonly callbackId: string | null;
      readonly messageId: number | null;
    }
  | { readonly kind: "ignore"; readonly reason: string };

/** The prefix of an inline option button's `callback_data`: `a:<event>:<option key>`. */
export const OPTION_CALLBACK_PREFIX = "a";
const CALLBACK_SEPARATOR = ":";
const KEEP_OPEN_PREFIX = /^keep open:\s*/i;

export const UNKNOWN_MESSAGE = "I can only take replies to orch messages";

/** The `callback_data` of the button for option `key` of an event. Telegram caps it at
 * 64 bytes; an event id and an option key of at most 3 characters stay far below. */
export function optionCallbackData(eventId: string, key: string): string {
  return [OPTION_CALLBACK_PREFIX, eventId, key].join(CALLBACK_SEPARATOR);
}

function pressed(callbackId: string, data: string, messageId: number): TelegramReply {
  if (data === KEEP_OPEN_CALLBACK) return { kind: "keepOpen", callbackId, messageId };
  const [prefix, eventId, key] = data.split(CALLBACK_SEPARATOR);
  if (prefix !== OPTION_CALLBACK_PREFIX || !eventId || !key) {
    return {
      kind: "refuse",
      message: "orch does not know this button",
      callbackId,
      messageId: null,
    };
  }
  if (key === NEEDS_WORDS_KEY) {
    return {
      kind: "note",
      callbackId,
      message: "Reply to this message with what to change",
    };
  }
  return {
    kind: "answer",
    eventId,
    text: key,
    free: false,
    keepOpen: false,
    callbackId,
    messageId,
  };
}

/** Reads one update from the bot's `getUpdates`. Only the configured chat is heard: a
 * message from any other chat is ignored, whatever it says. Typed words are read by the
 * message they reply to, which `lookup` maps to an event or an orchestrator: no id is
 * ever typed. Words that reply to nothing orch sent are refused, never guessed at. */
export function readTelegramReply(
  update: TelegramUpdate,
  chatId: string,
  lookup: (messageId: number) => TelegramMessage | null,
): TelegramReply {
  const callback = update.callback_query;
  if (callback !== undefined) {
    if (callback.message === undefined || String(callback.message.chat.id) !== chatId) {
      return { kind: "ignore", reason: "a button from another chat" };
    }
    const { message_id: messageId } = callback.message;
    return pressed(callback.id, callback.data ?? "", messageId);
  }
  const message = update.message;
  if (message === undefined) return { kind: "ignore", reason: "not a message" };
  if (String(message.chat.id) !== chatId) {
    return { kind: "ignore", reason: "a message from another chat" };
  }
  const text = message.text?.trim() ?? "";
  if (text === "") return { kind: "ignore", reason: "a message with no text" };
  const refuse = (why: string): TelegramReply => ({
    kind: "refuse",
    message: why,
    callbackId: null,
    messageId: message.message_id,
  });
  const repliedTo = message.reply_to_message;
  const known = repliedTo === undefined ? null : lookup(repliedTo.message_id);
  if (known === null) return refuse(UNKNOWN_MESSAGE);
  const messageId = message.message_id;
  if (known.kind === "system") {
    return known.orchestratorId === null
      ? refuse("that message is a summary; reply to the message of the event itself")
      : { kind: "tell", orchestratorId: known.orchestratorId, text, messageId };
  }
  if (known.eventId === null) return refuse(UNKNOWN_MESSAGE);
  if (known.kind === "ask")
    return { kind: "ask", eventId: known.eventId, text, messageId };
  return answerWords(known.eventId, text, messageId);
}

/** Typed words for one event. A `keep open:` start (any case; a phone capitalises it)
 * keeps the event open for the agent, and the words after it are what it works on. */
function answerWords(eventId: string, words: string, messageId: number): TelegramReply {
  const keep = KEEP_OPEN_PREFIX.exec(words);
  const text = keep === null ? words : words.slice(keep[0].length).trim();
  if (text === "") {
    return {
      kind: "refuse",
      message: "write what the agent should do after keep open:",
      callbackId: null,
      messageId,
    };
  }
  return {
    kind: "answer",
    eventId,
    text,
    free: true,
    keepOpen: keep !== null,
    callbackId: null,
    messageId,
  };
}
