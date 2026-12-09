import type { ArgsError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { flagValue } from "@/core/utils/args.utils.ts";
import {
  type StatusSetInput,
  type StatusSetOutput,
  StatusSetInputSchema,
} from "@/modules/agents/schemas/statusSet.schema.ts";

/** `status-set <done|need_orchestrator|background> [--until 45m] [--note "..."]` */
export function statusSetArgs(
  tokens: readonly string[],
): Result<StatusSetInput, ArgsError> {
  const state = tokens[0];
  if (state === undefined || state.startsWith("--")) {
    return {
      ok: false,
      error: { message: "give the state: done, need_orchestrator or background" },
    };
  }
  const until = flagValue(tokens, "--until");
  const note = flagValue(tokens, "--note") ?? "";
  const input = until === null ? { state, note } : { state, note, until };
  const parsed = StatusSetInputSchema.safeParse(input);
  return parsed.success
    ? { ok: true, value: parsed.data }
    : {
        ok: false,
        error: { message: "the state is done, need_orchestrator or background" },
      };
}

export function formatStatusSet(output: StatusSetOutput): readonly string[] {
  const until =
    output.until === null ? "" : ` until ${new Date(output.until).toISOString()}`;
  return [`${output.agent}: turn will end as ${output.state}${until}`];
}
