import type { ArgsError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { flagValue } from "@/core/utils/args.utils.ts";
import type { AdoptInput, AdoptOutput } from "@/modules/agents/schemas/adopt.schema.ts";

/** `adopt <terminal> --orchestrator <name> [--name <agent name>]` */
export function adoptArgs(tokens: readonly string[]): Result<AdoptInput, ArgsError> {
  const terminal = tokens[0];
  if (terminal === undefined || terminal.startsWith("--")) {
    return { ok: false, error: { message: "give the terminal to adopt, e.g. t4" } };
  }
  const orchestrator = flagValue(tokens, "--orchestrator");
  if (orchestrator === null) {
    return { ok: false, error: { message: "--orchestrator is required" } };
  }
  const name = flagValue(tokens, "--name");
  return {
    ok: true,
    value: name === null ? { terminal, orchestrator } : { terminal, orchestrator, name },
  };
}

export function formatAdopt(output: AdoptOutput): readonly string[] {
  return [
    `adopted ${output.terminal} as agent ${output.name} (${output.agentId}) of ${output.orchestrator}; state ${output.state}`,
  ];
}
