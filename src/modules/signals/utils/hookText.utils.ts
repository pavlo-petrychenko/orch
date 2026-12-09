import type { JsonValue } from "@/core/types/json.typedefs.ts";
import {
  AskUserQuestionInputSchema,
  ToolSummaryInputSchema,
} from "@/modules/gates/index.ts";
import {
  HC_SENDER,
  MAX_DETAIL_CHARS,
  PROMPT_HEAD_CHARS,
  TASK_NOTIFICATION_PREFIX,
} from "@/modules/signals/constants/signals.constants.ts";
import { AskResponseSchema } from "@/modules/signals/schemas/hookPayload.schema.ts";

function cut(text: string): string {
  const flat = text.replaceAll(/\s+/g, " ").trim();
  return flat.length > MAX_DETAIL_CHARS
    ? `${flat.slice(0, MAX_DETAIL_CHARS - 1)}…`
    : flat;
}

/** Claude Code starts such a turn itself when a background task returns. */
export function isTaskNotification(prompt: string): boolean {
  return prompt.trimStart().startsWith(TASK_NOTIFICATION_PREFIX);
}

/** Whether the `tool_response` of an `AskUserQuestion` carries at least one answer. */
export function isAnswered(toolResponse: JsonValue): boolean {
  const parsed = AskResponseSchema.safeParse(toolResponse);
  return parsed.success && Object.keys(parsed.data.answers).length > 0;
}

/** The terminal in `<hc from="tX">…`, the head `hc send` puts on a message, or null for
 * any other prompt. */
export function hcSender(prompt: string): string | null {
  return HC_SENDER.exec(prompt)?.[1] ?? null;
}

/** The first characters of a prompt on one line, to tell a person which prompt it was. */
export function promptHead(prompt: string): string {
  return prompt.replaceAll(/\s+/g, " ").trim().slice(0, PROMPT_HEAD_CHARS);
}

/** The questions of an `AskUserQuestion` call, as one line. */
export function questionText(toolInput: JsonValue): string {
  const parsed = AskUserQuestionInputSchema.safeParse(toolInput);
  const questions = parsed.success ? (parsed.data.questions ?? []) : [];
  const text = questions
    .map((question) => question.question ?? question.header ?? "")
    .join(" / ");
  return cut(text === "" ? "(question)" : text);
}

/** What a tool call does, in the words a person reads: its command, file or URL. */
export function toolSummary(toolInput: JsonValue): string {
  const parsed = ToolSummaryInputSchema.safeParse(toolInput);
  if (!parsed.success) return "";
  const input = parsed.data;
  return cut(input.command ?? input.file_path ?? input.url ?? input.description ?? "");
}
