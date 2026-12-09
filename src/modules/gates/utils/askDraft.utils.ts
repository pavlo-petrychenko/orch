import type { JsonValue } from "@/core/types/json.typedefs.ts";
import type { Draft } from "@/modules/events/index.ts";
import {
  MAX_DETAIL_CHARS,
  MAX_LABEL_CHARS,
  MAX_TEXT_CHARS,
  MAX_TITLE_CHARS,
  OPTION_KEYS,
} from "@/modules/gates/constants/gates.constants.ts";
import {
  type AskedQuestion,
  AskUserQuestionInputSchema,
} from "@/modules/gates/schemas/toolInput.schema.ts";

type AskedOption = { readonly label: string; readonly detail: string };

const FALLBACK_OPTIONS: readonly AskedOption[] = [
  { label: "Yes", detail: "Go ahead as proposed" },
  { label: "No", detail: "Do not" },
];

function cut(text: string, max: number): string {
  const flat = text.replaceAll(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

function questionsOf(toolInput: JsonValue): readonly AskedQuestion[] {
  const parsed = AskUserQuestionInputSchema.safeParse(toolInput);
  return parsed.success ? (parsed.data.questions ?? []) : [];
}

function optionsOf(question: AskedQuestion | undefined): readonly AskedOption[] {
  const options = (question?.options ?? []).flatMap((option) =>
    option.label === undefined || option.label === ""
      ? []
      : [
          {
            label: cut(option.label, MAX_LABEL_CHARS),
            detail: cut(option.description ?? "", MAX_DETAIL_CHARS),
          },
        ],
  );
  return options.length >= 2 ? options.slice(0, OPTION_KEYS.length) : FALLBACK_OPTIONS;
}

function textOf(question: AskedQuestion | undefined): string {
  const text = question?.question ?? question?.header ?? "";
  return text === "" ? "(the question had no text)" : text.slice(0, MAX_TEXT_CHARS);
}

/** The title of one question of several names its place and its header, so the answer
 * that comes back says which question it is for: "Q2 (Base): Rebase on master?". */
function titleOf(
  question: AskedQuestion | undefined,
  index: number,
  total: number,
): string {
  const text = question?.question ?? question?.header ?? "A question";
  if (total === 1) return cut(text, MAX_TITLE_CHARS);
  const header = question?.header;
  const label = header === undefined || header === "" ? "" : ` (${cut(header, 24)})`;
  return cut(`Q${index + 1}${label}: ${text}`, MAX_TITLE_CHARS);
}

/** The `question` events an AskUserQuestion call becomes: one per question, each with
 * its own text and choices, so the person's answer to one never settles another. `key` is
 * the call's key; a question's own is `key:<index>`, so a repeat of the same call
 * returns the same events. A call with no readable question is one event. */
export function askDraft(toolInput: JsonValue, asker: string, key: string): Draft[] {
  const questions = questionsOf(toolInput);
  const asked = questions.length === 0 ? [undefined] : questions;
  return asked.map((question, index) => ({
    kind: "question",
    priority: 2,
    title: titleOf(question, index, asked.length),
    line: `${asker} asked with AskUserQuestion`,
    blocks: [
      { type: "text", text: textOf(question) },
      {
        type: "options",
        items: optionsOf(question).map((option, position) => ({
          key: OPTION_KEYS[position] ?? "A",
          label: option.label,
          detail: option.detail,
        })),
      },
    ],
    dedupeKey: `${key}:${index}`,
    permission: null,
  }));
}
