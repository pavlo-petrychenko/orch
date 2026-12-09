import {
  AGENT_TEXT_CHARS,
  THREAD_BUTTONS_HINT,
  THREAD_HINT,
} from "@/modules/telegram/constants/telegram.constants.ts";
import { clipContext } from "@/modules/telegram/formatters/eventPing.formatter.ts";
import { escapeHtml } from "@/modules/telegram/utils/escapeHtml.utils.ts";

/** Words of an agent or an orchestrator, on an event's Ask thread: who, then the text in
 * a quote. The foot says a reply goes on with the thread, and, when the message carries
 * buttons, that they answer the event. */
export function formatAgentText(from: string, text: string, hasButtons: boolean): string {
  return [
    `💬 <b>${escapeHtml(from)}</b>:`,
    `<blockquote>${escapeHtml(clipContext(text, AGENT_TEXT_CHARS))}</blockquote>`,
    `<i>${hasButtons ? THREAD_BUTTONS_HINT : THREAD_HINT}</i>`,
  ].join("\n");
}
