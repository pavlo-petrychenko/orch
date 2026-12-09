import type { ArgsError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import type {
  ArchiveInput,
  ArchiveOutput,
} from "@/modules/orchestrators/schemas/archive.schema.ts";

/** `archive <name>` */
export function archiveArgs(tokens: readonly string[]): Result<ArchiveInput, ArgsError> {
  const name = tokens[0];
  if (name === undefined || name.startsWith("--")) {
    return { ok: false, error: { message: "give the orchestrator's name" } };
  }
  return { ok: true, value: { name } };
}

export function formatArchive(output: ArchiveOutput): readonly string[] {
  return [
    `archived orchestrator ${output.name} (${output.orchestratorId}); the board drops it`,
  ];
}
