import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import { formatSpawn, spawnArgs } from "@/modules/agents/formatters/spawn.formatter.ts";
import {
  SpawnInputSchema,
  SpawnOutputSchema,
} from "@/modules/agents/schemas/spawn.schema.ts";
import { SpawnUseCase } from "@/modules/agents/useCases/spawn.useCase.ts";

@Operation({
  name: "agents.spawn",
  summary: "start a new agent in its own worktree, with a brief",
  surfaces: ["cli", "rpc", "mcp"],
  scopes: CALLER_SCOPES,
  input: SpawnInputSchema,
  output: SpawnOutputSchema,
  Handler: SpawnUseCase,
  cli: {
    path: ["spawn"],
    usage:
      "spawn <name> --repo <path> --branch <branch> [--base <ref>] [--services <list>] (--brief <text> | --brief-file <path>) [--orchestrator <name>]",
    flags: [
      { name: "--repo", takesValue: true },
      { name: "--branch", takesValue: true },
      { name: "--base", takesValue: true },
      { name: "--services", takesValue: true },
      { name: "--brief", takesValue: true },
      { name: "--brief-file", takesValue: true },
      { name: "--orchestrator", takesValue: true },
    ],
    hidden: false,
    mapArgs: spawnArgs,
    render: formatSpawn,
  },
  mcp: {
    toolName: "agent_spawn",
    description:
      "Start a new agent: a Claude session in its own git worktree of `repo` (inside your workspace or scope), on the new branch `branch` from `base` (default: the repo's setting). `brief` is its full task in markdown; orch saves it to your home's briefs/ and the agent's first message points to it. `services` is the repo's worktree services list, if it has one. Returns at once with state spawning; the worktree takes up to minutes. orch wakes you if the worktree fails or the session does not start.",
  },
})
export class SpawnOperation {}
