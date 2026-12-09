import type { ArgsError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { flagValue } from "@/core/utils/args.utils.ts";
import type {
  ReleaseInput,
  ReleaseOutput,
} from "@/modules/agents/schemas/release.schema.ts";

/** `release <agent id or name> [--orchestrator <name>]` */
export function releaseArgs(tokens: readonly string[]): Result<ReleaseInput, ArgsError> {
  const agent = tokens[0];
  if (agent === undefined || agent.startsWith("--")) {
    return { ok: false, error: { message: "give the agent id or name" } };
  }
  const orchestrator = flagValue(tokens, "--orchestrator");
  return { ok: true, value: orchestrator === null ? { agent } : { agent, orchestrator } };
}

export function formatRelease(output: ReleaseOutput): readonly string[] {
  return [
    `released agent ${output.name} (${output.agentId}); terminal ${output.terminal} is untouched`,
  ];
}
