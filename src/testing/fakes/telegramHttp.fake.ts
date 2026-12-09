import type { JsonValue } from "@/core/types/json.typedefs.ts";
import type {
  TelegramError,
  TelegramHttp,
  TelegramKeyboard,
  TelegramRawUpdate,
} from "@/gateways/telegramHttp/telegramHttp.typedefs.ts";

export type SentMessage = {
  readonly chatId: string;
  readonly html: string;
  /** Only when the message went with buttons. */
  readonly keyboard?: TelegramKeyboard | undefined;
  /** Only when the message answered another one. */
  readonly replyTo?: number | undefined;
};

export type EditedMessage = {
  readonly messageId: number;
  readonly html: string;
  readonly keyboard: TelegramKeyboard;
};

export type TelegramHttpFake = TelegramHttp & {
  readonly messages: readonly SentMessage[];
  /** Every edit of a message, in order. */
  readonly edits: readonly EditedMessage[];
  /** Makes the next send fail with this error. */
  readonly failNext: (error: TelegramError) => void;
  /** Updates the bot receives: a pending long poll returns with them at once. */
  readonly pushUpdate: (updateId: number, body: JsonValue) => void;
  /** Makes the next `getUpdates` calls fail, one error each. */
  readonly failPolls: (errors: readonly TelegramError[]) => void;
  /** The offset of every `getUpdates` call so far. */
  readonly offsets: readonly (number | null)[];
  /** `[callbackId, text]` of every acknowledged button press. */
  readonly acknowledged: readonly (readonly [string, string | null])[];
  /** Long polls that are waiting for an update right now. */
  readonly waiting: () => number;
};

/** A `TelegramHttp` with no network: it records and numbers messages, and a long poll
 * waits for `pushUpdate` or an abort, as the real one waits for Telegram. */
export function makeTelegramHttpFake(): TelegramHttpFake {
  const messages: SentMessage[] = [];
  const edits: EditedMessage[] = [];
  const offsets: (number | null)[] = [];
  const acknowledged: (readonly [string, string | null])[] = [];
  const updates: TelegramRawUpdate[] = [];
  const wakers = new Set<() => void>();
  let pendingFailure: TelegramError | null = null;
  let pollFailures: readonly TelegramError[] = [];
  const dueFor = (offset: number | null) =>
    updates.filter((update) => update.updateId >= (offset ?? 0));
  const getUpdates: TelegramHttp["getUpdates"] = (offset, _timeoutS, signal) => {
    offsets.push(offset);
    const failure = pollFailures[0];
    if (failure !== undefined) {
      pollFailures = pollFailures.slice(1);
      return Promise.resolve({ ok: false, error: failure });
    }
    const due = dueFor(offset);
    if (due.length > 0) return Promise.resolve({ ok: true, value: due });
    return new Promise((resolve) => {
      const finish = (): void => {
        wakers.delete(finish);
        signal.removeEventListener("abort", aborted);
        resolve({ ok: true, value: dueFor(offset) });
      };
      const aborted = (): void => {
        wakers.delete(finish);
        resolve({
          ok: false,
          error: { kind: "network", message: "aborted", retryAfterSeconds: null },
        });
      };
      wakers.add(finish);
      signal.addEventListener("abort", aborted, { once: true });
    });
  };
  return {
    messages,
    edits,
    offsets,
    acknowledged,
    failNext: (error) => {
      pendingFailure = error;
    },
    failPolls: (errors) => {
      pollFailures = errors;
    },
    pushUpdate: (updateId, body) => {
      updates.push({ updateId, body });
      for (const wake of wakers) wake();
    },
    waiting: () => wakers.size,
    getUpdates,
    answerCallbackQuery: (callbackId, text) => {
      acknowledged.push([callbackId, text]);
      return Promise.resolve({ ok: true, value: null });
    },
    editMessage: (_chatId, messageId, html, keyboard = []) => {
      edits.push({ messageId, html, keyboard });
      return Promise.resolve({ ok: true, value: null });
    },
    sendMessage: (chatId, html, options = {}) => {
      if (pendingFailure !== null) {
        const error = pendingFailure;
        pendingFailure = null;
        return Promise.resolve({ ok: false, error });
      }
      const { keyboard, replyTo } = options;
      messages.push({
        chatId,
        html,
        keyboard: keyboard?.length === 0 ? undefined : keyboard,
        replyTo,
      });
      return Promise.resolve({ ok: true, value: { messageId: messages.length } });
    },
  };
}
