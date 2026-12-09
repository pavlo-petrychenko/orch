import type { ArgsError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { flagValue, hasFlag } from "@/core/utils/args.utils.ts";
import type { CloseInput, CloseOutput } from "@/modules/agents/schemas/close.schema.ts";

/** `close <agent> [--remove-worktree] [--orchestrator <name>]` */
export function closeArgs(tokens: readonly string[]): Result<CloseInput, ArgsError> {
  const agent = tokens[0];
  if (agent === undefined || agent.startsWith("--")) {
    return { ok: false, error: { message: "give the agent's name or id" } };
  }
  const orchestrator = flagValue(tokens, "--orchestrator");
  const input = { agent, remove_worktree: hasFlag(tokens, "--remove-worktree") };
  return { ok: true, value: orchestrator === null ? input : { ...input, orchestrator } };
}

export function formatClose(output: CloseOutput): readonly string[] {
  const worktree =
    output.worktree === null
      ? "no worktree"
      : `worktree ${output.worktree} ${output.worktreeRemoved ? "removed" : "kept"}`;
  return [
    `closed agent ${output.name} (${output.agentId}); ${worktree}`,
    `transcript ${output.archivePath ?? "not archived"}`,
    ...output.notes,
  ];
}
