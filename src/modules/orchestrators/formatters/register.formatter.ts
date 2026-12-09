import type { ArgsError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { flagValue } from "@/core/utils/args.utils.ts";
import type {
  RegisterInput,
  RegisterOutput,
} from "@/modules/orchestrators/schemas/register.schema.ts";

/** `register [--name <name>] [--terminal <id>]` */
export function registerArgs(
  tokens: readonly string[],
): Result<RegisterInput, ArgsError> {
  const value: RegisterInput = {
    name: flagValue(tokens, "--name"),
    terminal: flagValue(tokens, "--terminal"),
  };
  return { ok: true, value };
}

export function formatRegister(output: RegisterOutput): readonly string[] {
  const verb = output.again ? "registered again" : "registered";
  return [
    `${verb} orchestrator ${output.name} (${output.orchestratorId}) in ${output.terminal}`,
  ];
}
