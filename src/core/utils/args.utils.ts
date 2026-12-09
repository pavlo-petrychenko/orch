import { JsonValueSchema } from "@/core/schemas/json.schema.ts";
import type { JsonValue } from "@/core/types/json.typedefs.ts";
import type { ArgsError, CliFlag } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";

/** For a command that takes no arguments: any token is a usage error. */
export function noArgs(
  tokens: readonly string[],
): Result<Record<string, never>, ArgsError> {
  const first = tokens[0];
  if (first !== undefined) {
    return { ok: false, error: { message: `unexpected argument: ${first}` } };
  }
  return { ok: true, value: {} };
}

export function hasFlag(tokens: readonly string[], flag: string): boolean {
  return tokens.includes(flag);
}

export function flagValue(tokens: readonly string[], flag: string): string | null {
  const index = tokens.indexOf(flag);
  if (index === -1) return null;
  return tokens[index + 1] ?? null;
}

const HELP_FLAGS: ReadonlySet<string> = new Set(["-h", "--help"]);
const NEGATIVE_NUMBER = /^-\d/;

/** What a command line holds beyond its operands: whether help was asked for, and the
 * first flag the command does not declare. */
export type ArgScan = {
  readonly wantsHelp: boolean;
  readonly unknownFlag: string | null;
};

/** Walks the tokens once. The token after a flag that takes a value is that value,
 * whatever it looks like, so `--text --help` is a text. A lone `-` and a negative
 * number are operands. */
export function scanArgs(tokens: readonly string[], flags: readonly CliFlag[]): ArgScan {
  let wantsHelp = false;
  let unknownFlag: string | null = null;
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index] ?? "";
    if (!token.startsWith("-") || token === "-" || NEGATIVE_NUMBER.test(token)) continue;
    if (HELP_FLAGS.has(token)) {
      wantsHelp = true;
      continue;
    }
    const declared = flags.find((flag) => flag.name === token);
    if (declared === undefined) unknownFlag ??= token;
    else if (declared.takesValue) index += 1;
  }
  return { wantsHelp, unknownFlag };
}

/** A text is JSON when it parses as JSON (`10`, `[2, 4]`, `true`, `null`) and a plain
 * string otherwise (`09:30`). */
export function jsonOrString(text: string): JsonValue {
  try {
    const parsed = JsonValueSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : text;
  } catch {
    return text;
  }
}
