import type {
  TelegramError,
  TelegramKeyboard,
} from "@/gateways/telegramHttp/telegramHttp.typedefs.ts";
import type { QueueEventKind } from "@/modules/journal/index.ts";

export type RateLimits = {
  readonly perSecond: number;
  readonly perMinute: number;
};

/** A send that never reached Telegram: the local limiter asked to wait, or no chat is
 * configured. Anything else is the gateway's own error. */
export type TelegramSendError =
  | TelegramError
  | { readonly kind: "throttled"; readonly message: string; readonly waitMs: number }
  | { readonly kind: "no_chat"; readonly message: string };

/** What a message orch sent is about, for a reply to it: `event` is an event's own
 * message (a ping or a re-ping), `ask` a line of its Ask thread, `confirm` orch's line
 * about an answer, `system` a message about an orchestrator or a summary. */
export type TelegramMessageKind = "event" | "ask" | "confirm" | "system";

export type TelegramMessage = {
  readonly messageId: number;
  readonly kind: TelegramMessageKind;
  readonly eventId: string | null;
  readonly orchestratorId: string | null;
  readonly html: string;
  /** The words of the answer a confirmation is about. */
  readonly detail: string | null;
  readonly createdAt: number;
};

/** Everything one event's message shows. `repeat` is a re-ping. */
export type EventMessageView = {
  readonly eventId: string;
  readonly eventKind: QueueEventKind;
  readonly priority: number;
  readonly title: string;
  readonly context: string;
  readonly orchestrator: string;
  readonly agent: string | null;
  readonly waitedMs: number;
  readonly repeat: boolean;
  readonly options: readonly {
    readonly key: string;
    readonly label: string;
    readonly rec: boolean;
  }[];
};

export type { TelegramKeyboard };
