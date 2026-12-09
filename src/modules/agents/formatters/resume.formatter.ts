import type { ArgsError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { flagValue } from "@/core/utils/args.utils.ts";
import type {
  ResumeInput,
  ResumeOutput,
} from "@/modules/agents/schemas/resume.schema.ts";

/** `resume <agent> [--orchestrator <name>]` */
export function resumeArgs(tokens: readonly string[]): Result<ResumeInput, ArgsError> {
  const agent = tokens[0];
  if (agent === undefined || agent.startsWith("--")) {
    return { ok: false, error: { message: "give the agent's name or id" } };
  }
  const orchestrator = flagValue(tokens, "--orchestrator");
  return { ok: true, value: orchestrator === null ? { agent } : { agent, orchestrator } };
}

export function formatResume(output: ResumeOutput): readonly string[] {
  return [
    `resuming agent ${output.name} (${output.agentId}) in ${output.terminal}; state ${output.state}`,
  ];
}
