import type { ArgsError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { flagValue } from "@/core/utils/args.utils.ts";
import type { SpawnInput, SpawnOutput } from "@/modules/agents/schemas/spawn.schema.ts";

/** `spawn <name> --repo <path> --branch <branch> [--base <ref>] [--services <list>]
 * (--brief <text> | --brief-file <path>) [--orchestrator <name>]` */
export function spawnArgs(tokens: readonly string[]): Result<SpawnInput, ArgsError> {
  const name = tokens[0];
  if (name === undefined || name.startsWith("--")) {
    return { ok: false, error: { message: "give the agent's name first" } };
  }
  const repo = flagValue(tokens, "--repo");
  const branch = flagValue(tokens, "--branch");
  if (repo === null || branch === null) {
    return { ok: false, error: { message: "--repo and --branch are required" } };
  }
  const optional = {
    base: flagValue(tokens, "--base"),
    services: flagValue(tokens, "--services"),
    brief: flagValue(tokens, "--brief"),
    briefFile: flagValue(tokens, "--brief-file"),
    orchestrator: flagValue(tokens, "--orchestrator"),
  };
  const given = Object.fromEntries(
    Object.entries(optional).filter(([, value]) => value !== null),
  );
  return { ok: true, value: { name, repo, branch, ...given } };
}

export function formatSpawn(output: SpawnOutput): readonly string[] {
  return [
    `spawning agent ${output.name} (${output.agentId}) for ${output.orchestrator}`,
    `worktree ${output.worktree}`,
    `brief ${output.briefPath}`,
  ];
}
