import {
  CONTEXT_CHARS,
  EVENT_KIND_STYLES,
} from "@/modules/telegram/constants/telegram.constants.ts";
import type { EventMessageView } from "@/modules/telegram/types/telegram.typedefs.ts";
import { escapeHtml } from "@/modules/telegram/utils/escapeHtml.utils.ts";
import { compactSpan } from "@/modules/telegram/utils/span.utils.ts";

const ELLIPSIS = "…";
const MANY_BLANK_LINES = /\n{3,}/g;

/** The text cut to `max` characters, marked when cut; its line breaks stay. */
export function clipContext(text: string, max: number = CONTEXT_CHARS): string {
  const tidy = text.trim().replaceAll(MANY_BLANK_LINES, "\n\n");
  return tidy.length <= max ? tidy : `${tidy.slice(0, max - ELLIPSIS.length)}${ELLIPSIS}`;
}

/** Who raised the event, as `orchestrator › agent`, or the orchestrator alone. */
export function sourceLine(orchestrator: string, agent: string | null): string {
  return agent === null ? orchestrator : `${orchestrator} › ${agent}`;
}

/** One event as a message of its own: what it is and how urgent, its title, who raised it
 * and how long it waits, a short context, the options as the buttons mirror them, and
 * what a reply does. A re-ping is the same message with the wait on top. The event id is
 * the one small line at the foot. */
export function formatEventMessage(view: EventMessageView): string {
  const style = EVENT_KIND_STYLES[view.eventKind];
  const source = sourceLine(view.orchestrator, view.agent);
  const waited = compactSpan(view.waitedMs);
  const head = view.repeat
    ? [`⏰ Still waiting · ${waited}`, `${style.icon} ${style.label} · P${view.priority}`]
    : [`${style.icon} ${style.label} · P${view.priority}`];
  const dim = view.repeat ? source : `${source} · waiting ${waited}`;
  const options = view.options.map(
    (option) =>
      `<b>${escapeHtml(option.key)}</b> — ${escapeHtml(option.label)}${option.rec ? " ⭐" : ""}`,
  );
  const context = clipContext(view.context);
  return [
    head.join("\n"),
    `<b>${escapeHtml(view.title)}</b>`,
    `<i>${escapeHtml(dim)}</i>`,
    ...(context === "" ? [] : ["", escapeHtml(context)]),
    ...(options.length === 0 ? [] : ["", ...options]),
    "",
    `<i>${style.hint}</i>`,
    `<code>${escapeHtml(view.eventId)}</code>`,
  ].join("\n");
}
