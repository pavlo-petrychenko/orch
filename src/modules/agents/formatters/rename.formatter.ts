import type { ArgsError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { hasFlag } from "@/core/utils/args.utils.ts";
import type {
  RenameInput,
  RenameOutput,
} from "@/modules/agents/schemas/rename.schema.ts";

/** `rename <agent> <new name> [--orchestrator]`: with the flag, the first operand is an
 * orchestrator instead of an agent. */
export function renameArgs(tokens: readonly string[]): Result<RenameInput, ArgsError> {
  const operands = tokens.filter((token) => !token.startsWith("--"));
  const [target, name, extra] = operands;
  if (target === undefined || name === undefined || extra !== undefined) {
    return { ok: false, error: { message: "expected <agent> <new name>" } };
  }
  return {
    ok: true,
    value: { target, name, orchestrator: hasFlag(tokens, "--orchestrator") },
  };
}

export function formatRename(output: RenameOutput): readonly string[] {
  return [`renamed ${output.kind} ${output.previous} to ${output.name} (${output.id})`];
}
