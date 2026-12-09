import type { Result } from "@/core/types/result.typedefs.ts";

/** What a repo's worktree templates may name. */
export type TemplateValues = Readonly<Record<string, string>>;

const PLACEHOLDER = /\{([a-z_]+)\}/g;
const QUOTES = new Set(['"', "'"]);

/** Splits a command line on spaces outside quotes; quotes group and are dropped. No
 * other shell syntax: the command never runs through a shell. */
export function splitCommand(line: string): Result<readonly string[], string> {
  const tokens: string[] = [];
  let current = "";
  let quote: string | null = null;
  let started = false;
  for (const char of line) {
    if (quote !== null) {
      if (char === quote) quote = null;
      else current += char;
    } else if (QUOTES.has(char)) {
      quote = char;
      started = true;
    } else if (char === " " || char === "\t") {
      if (started) tokens.push(current);
      current = "";
      started = false;
    } else {
      current += char;
      started = true;
    }
  }
  if (quote !== null) return { ok: false, error: `unclosed ${quote} in: ${line}` };
  if (started) tokens.push(current);
  if (tokens.length === 0) return { ok: false, error: "the command is empty" };
  return { ok: true, value: tokens };
}

/** Fills `{name}` placeholders; one the values do not name is an error, so a typo in
 * the config never runs as text. */
export function fillTemplate(
  text: string,
  values: TemplateValues,
): Result<string, string> {
  const unknown = [...text.matchAll(PLACEHOLDER)]
    .map((match) => match[1] ?? "")
    .find((name) => values[name] === undefined);
  if (unknown !== undefined) {
    return { ok: false, error: `unknown placeholder {${unknown}} in: ${text}` };
  }
  return {
    ok: true,
    value: text.replaceAll(PLACEHOLDER, (_, name: string) => values[name] ?? ""),
  };
}

/** The argv a repo's worktree command template gives: split first, then filled, so a
 * value with a space stays one argument. */
export function renderCommand(
  template: string,
  values: TemplateValues,
): Result<readonly string[], string> {
  const split = splitCommand(template);
  if (!split.ok) return split;
  const filled: string[] = [];
  for (const token of split.value) {
    const one = fillTemplate(token, values);
    if (!one.ok) return one;
    filled.push(one.value);
  }
  return { ok: true, value: filled };
}

/** The last lines a failed command wrote, for the wake that reports it. */
export function outputTail(stdout: string, stderr: string, maxLines: number): string {
  const lines = `${stdout}\n${stderr}`.split("\n").filter((line) => line.trim() !== "");
  return lines.slice(-maxLines).join("\n");
}
