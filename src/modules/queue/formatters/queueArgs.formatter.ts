import type { ArgsError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { hasFlag } from "@/core/utils/args.utils.ts";
import { parseDurationMs } from "@/core/utils/duration.utils.ts";
import type { AnswerInput } from "@/modules/queue/schemas/answer.schema.ts";
import type { AskInput } from "@/modules/queue/schemas/ask.schema.ts";
import type { KeepInput } from "@/modules/queue/schemas/keep.schema.ts";
import type { PermissionAnswerInput } from "@/modules/queue/schemas/permissionAnswer.schema.ts";
import type { SnoozeInput } from "@/modules/queue/schemas/snooze.schema.ts";

function usage(text: string): Result<never, ArgsError> {
  return { ok: false, error: { message: `usage: orch ${text}` } };
}

function operands(tokens: readonly string[]): readonly string[] {
  return tokens.filter((token) => !token.startsWith("--"));
}

const ANSWER_USAGE = "answer <event> [--text] [--keep-open] <option or text>";
const ASK_USAGE = 'ask <event> [--hand-back] "<question>"';

/** `answer <event> [--text] [--keep-open] <option | words...>`. */
export function answerArgs(tokens: readonly string[]): Result<AnswerInput, ArgsError> {
  const [id, ...words] = operands(tokens);
  const text = words.join(" ").trim();
  if (id === undefined || text === "") return usage(ANSWER_USAGE);
  const value: AnswerInput = { id, text };
  if (hasFlag(tokens, "--text")) value.free = true;
  if (hasFlag(tokens, "--keep-open")) value.keepOpen = true;
  return { ok: true, value };
}

/** `allow <event> [--always]`. */
export function allowArgs(
  tokens: readonly string[],
): Result<PermissionAnswerInput, ArgsError> {
  const [id, extra] = operands(tokens);
  if (id === undefined || extra !== undefined) return usage("allow <event> [--always]");
  if (hasFlag(tokens, "--always")) {
    return { ok: true, value: { id, decision: "allow", always: true } };
  }
  return { ok: true, value: { id, decision: "allow" } };
}

/** `deny <event> [reason...]`. */
export function denyArgs(
  tokens: readonly string[],
): Result<PermissionAnswerInput, ArgsError> {
  const [id, ...words] = tokens;
  if (id === undefined) return usage("deny <event> [reason]");
  const reason = words.join(" ").trim();
  if (reason === "") return { ok: true, value: { id, decision: "deny" } };
  return { ok: true, value: { id, decision: "deny", reason } };
}

/** `keep <event>`. */
export function keepArgs(tokens: readonly string[]): Result<KeepInput, ArgsError> {
  const [id, extra] = tokens;
  if (id === undefined || extra !== undefined) return usage("keep <event>");
  return { ok: true, value: { id } };
}

/** `snooze <event> <duration>`. */
export function snoozeArgs(tokens: readonly string[]): Result<SnoozeInput, ArgsError> {
  const [id, duration, extra] = tokens;
  if (id === undefined || duration === undefined || extra !== undefined) {
    return usage("snooze <event> <duration, like 30m or 2h>");
  }
  const parsed = parseDurationMs(duration);
  if (!parsed.ok) return { ok: false, error: { message: parsed.error } };
  return { ok: true, value: { id, forMs: parsed.value } };
}

/** `ask <event> [--hand-back] <text...>`. */
export function askArgs(tokens: readonly string[]): Result<AskInput, ArgsError> {
  const [id, ...words] = operands(tokens);
  const text = words.join(" ").trim();
  if (id === undefined || text === "") return usage(ASK_USAGE);
  return hasFlag(tokens, "--hand-back")
    ? { ok: true, value: { id, text, handBack: true } }
    : { ok: true, value: { id, text } };
}
