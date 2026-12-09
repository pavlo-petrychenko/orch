import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import {
  KIND_ACTIONS,
  OPTION_ACTION,
  TEXT_ACTION,
} from "@/modules/events/constants/events.constants.ts";
import type { QueueEvent } from "@/modules/journal/index.ts";

import { optionsOf } from "./blockRules.utils.ts";
import { blocksOf } from "./eventView.utils.ts";

/** What the person typed, read against the event: an option key, one of the kind's action
 * words, or (for a question) free text. */
export type AnswerDraft = {
  readonly action: string;
  readonly option: string | null;
  readonly text: string | null;
};

function actionWords(kind: QueueEvent["kind"]): readonly string[] {
  switch (kind) {
    case "review":
      return KIND_ACTIONS.review;
    case "manual_action":
      return KIND_ACTIONS.manual_action;
    case "general":
      return KIND_ACTIONS.general;
    default:
      return [];
  }
}

/** The options the event offers, in order: what a button per option is made from. A kind
 * The person does not answer with an option (a permission, a plan) offers none. */
export function optionsOfEvent(
  event: QueueEvent,
): readonly { readonly key: string; readonly label: string; readonly rec: boolean }[] {
  if (event.kind === "permission" || event.kind === "plan_review") return [];
  return optionsOf(blocksOf(event)).map(({ key, label, rec }) => ({
    key,
    label,
    rec: rec === true,
  }));
}

/** The forms an answer to this event may take, for the error and for `orch show`. */
export function answerForms(event: QueueEvent): readonly string[] {
  const keys = optionsOf(blocksOf(event)).map((option) => option.key);
  const forms = [...keys, ...actionWords(event.kind)];
  return event.kind === "question" ? [...forms, "free text"] : forms;
}

export function parseAnswer(
  event: QueueEvent,
  words: readonly string[],
): Result<AnswerDraft, string> {
  const text = words.join(" ").trim();
  if (event.kind === "permission") {
    return err("a permission is answered with orch allow or orch deny");
  }
  if (event.kind === "plan_review") {
    return err("a plan is answered in plan review, not here");
  }
  const first = (words[0] ?? "").toLowerCase();
  const rest = words.slice(1).join(" ").trim();
  const option = optionsOf(blocksOf(event)).find(
    (candidate) => candidate.key.toLowerCase() === first,
  );
  if (option !== undefined) {
    return ok({
      action: OPTION_ACTION,
      option: option.key,
      text: rest === "" ? null : rest,
    });
  }
  const action = actionWords(event.kind).find((candidate) => candidate === first);
  if (action !== undefined) {
    if (action === "changes" && rest === "") {
      return err("say what to change: orch answer <event> changes <text>");
    }
    return ok({ action, option: null, text: rest === "" ? null : rest });
  }
  if (event.kind === "question" && text !== "") {
    return ok({ action: TEXT_ACTION, option: null, text });
  }
  return err(
    `"${text}" is not an answer to a ${event.kind} event; answer with ${answerForms(event).join(", ")}`,
  );
}

/** Free text as the answer, for any kind that takes one: the words are never read as
 * an option. A permission's free text is a reason to deny, and a plan is answered in
 * plan review. */
export function parseFreeAnswer(
  event: QueueEvent,
  text: string,
): Result<AnswerDraft, string> {
  const trimmed = text.trim();
  if (event.kind === "permission") {
    return err(
      "a permission takes free text only as a reason to deny: orch deny <event> <reason>",
    );
  }
  if (event.kind === "plan_review") {
    return err("a plan is answered in plan review, not here");
  }
  if (trimmed === "") return err("say something: the answer is empty");
  return ok({ action: TEXT_ACTION, option: null, text: trimmed });
}

/** What to type to answer this event, for `orch show` and the ask reply. Empty once it
 * no longer waits. */
export function answerHint(event: QueueEvent): string {
  if (
    event.state === "resolved" ||
    event.state === "expired" ||
    event.state === "answered"
  ) {
    return "";
  }
  if (event.state === "handed_back") {
    return `handed back: ${event.agentId === null ? "the orchestrator" : "the agent"} works on it and asks again; answer anyway with: orch answer ${event.id} ${answerForms(event).join("|")}`;
  }
  switch (event.kind) {
    case "permission":
      return `answer with: orch allow ${event.id} [--always]  or  orch deny ${event.id}`;
    case "plan_review":
      return "open it in plan review";
    case "fyi":
      return "";
    default:
      return `answer with: orch answer ${event.id} ${answerForms(event).join("|")}`;
  }
}
