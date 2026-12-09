import { optionsOfEvent } from "@/modules/events/index.ts";
import type { QueueEvent } from "@/modules/journal/index.ts";
import {
  BUTTON_LABEL_CHARS,
  CALLBACK_DATA_MAX_BYTES,
  KIND_BUTTONS,
} from "@/modules/telegram/constants/telegram.constants.ts";
import { clipText } from "@/modules/telegram/formatters/replyOutcome.formatter.ts";
import type { TelegramKeyboard } from "@/modules/telegram/types/telegram.typedefs.ts";
import { optionCallbackData } from "@/modules/telegram/utils/telegramReply.utils.ts";

const OPEN_PLAN_LABEL = "Open plan";
const LOCAL_HOSTS: ReadonlySet<string> = new Set([
  "localhost",
  "127.0.0.1",
  "[::1]",
  "0.0.0.0",
]);
type KindAction = { readonly key: string; readonly label: string };

const encoder = new TextEncoder();

/** A link Telegram will take on a button: it refuses a whole message over one that points
 * at the machine the plan runs on. */
function publicUrl(link: string): string | null {
  try {
    const url = new URL(link);
    const web = url.protocol === "http:" || url.protocol === "https:";
    return web && !LOCAL_HOSTS.has(url.hostname) ? url.href : null;
  } catch {
    return null;
  }
}

function kindActions(kind: QueueEvent["kind"]): readonly KindAction[] {
  switch (kind) {
    case "manual_action":
    case "review":
    case "general":
      return KIND_BUTTONS[kind];
    default:
      return [];
  }
}

function fits(callbackData: string, key: string): boolean {
  return (
    encoder.encode(callbackData).length <= CALLBACK_DATA_MAX_BYTES && !key.includes(":")
  );
}

/** The buttons under an event's message: one row per option; for a kind with its own
 * actions (manual action, review, general) one row of them; for a plan, a link to open it
 * when it has a public one. A button whose data Telegram would refuse is left out. */
export function eventKeyboard(event: QueueEvent): TelegramKeyboard {
  if (event.kind === "plan_review") {
    const url = event.plan === null ? null : publicUrl(event.plan.url);
    return url === null ? [] : [[{ text: OPEN_PLAN_LABEL, url }]];
  }
  const actions = kindActions(event.kind);
  if (actions.length > 0) {
    const row = actions.flatMap(({ key, label }) => {
      const callbackData = optionCallbackData(event.id, key);
      return fits(callbackData, key) ? [{ text: label, callbackData }] : [];
    });
    return row.length === 0 ? [] : [row];
  }
  return optionsOfEvent(event).flatMap(({ key, label }) => {
    const callbackData = optionCallbackData(event.id, key);
    return fits(callbackData, key)
      ? [[{ text: clipText(`${key} — ${label}`, BUTTON_LABEL_CHARS), callbackData }]]
      : [];
  });
}
