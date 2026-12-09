import type { ArgsError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { flagValue } from "@/core/utils/args.utils.ts";
import type {
  ExpectInput,
  ExpectOutput,
} from "@/modules/agents/schemas/expect.schema.ts";

/** `expect --what "<what you wait for>" --by <40m|ISO time>` */
export function expectArgs(tokens: readonly string[]): Result<ExpectInput, ArgsError> {
  const what = flagValue(tokens, "--what");
  const by = flagValue(tokens, "--by");
  if (what === null || what.trim() === "") {
    return { ok: false, error: { message: "--what is required: what you wait for" } };
  }
  if (by === null) {
    return { ok: false, error: { message: "--by is required: a duration like 40m" } };
  }
  return { ok: true, value: { what, by } };
}

export function formatExpect(output: ExpectOutput): readonly string[] {
  return [
    `${output.agent}: waiting for "${output.what}" by ${new Date(output.by).toISOString()}`,
  ];
}
