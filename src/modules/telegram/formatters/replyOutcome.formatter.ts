import { CONFIRM_TEXT_CHARS } from "@/modules/telegram/constants/telegram.constants.ts";
import { escapeHtml } from "@/modules/telegram/utils/escapeHtml.utils.ts";

const ELLIPSIS = "…";

/** The words on one line, at most `max` characters, marked when cut. */
export function clipText(text: string, max: number): string {
  const line = text.trim().replaceAll(/\s+/g, " ");
  return line.length <= max ? line : `${line.slice(0, max - ELLIPSIS.length)}${ELLIPSIS}`;
}

function shown(text: string): string {
  return escapeHtml(clipText(text, CONFIRM_TEXT_CHARS));
}

/** The short line that says an answer went in, as a reply to the words. */
export function formatAnswered(text: string, keepOpen: boolean): string {
  return `✓ ${keepOpen ? "Answered, kept open" : "Answered"}: ${shown(text)}`;
}

/** The same line once the answer is handed back: told to the agent, when it had it. */
export function formatKeptOpen(text: string, toldAgent: boolean): string {
  return `✓ Answered, ${toldAgent ? "the agent was told to keep it open" : "kept open"}: ${shown(text)}`;
}

/** The line that says a question went to the thread of an event. */
export function formatAsked(text: string): string {
  return `✓ Asked: ${shown(text)}`;
}

/** The line that says words went to an orchestrator. */
export function formatToldOrchestrator(name: string, text: string): string {
  return `✓ Sent to ${escapeHtml(name)}: ${shown(text)}`;
}

/** The line a pressed option adds to its message, once the keyboard is gone. */
export function formatChose(html: string, chose: string): string {
  return `${html}\n\n✓ You chose: ${escapeHtml(chose)}`;
}

/** The line a button adds when it could not answer. */
export function formatNotChosen(html: string, why: string): string {
  return `${html}\n\n✗ ${escapeHtml(why)}`;
}

/** The one line that says why an update did not answer anything. */
export function formatRefused(message: string): string {
  return `✗ ${escapeHtml(message)}`;
}
