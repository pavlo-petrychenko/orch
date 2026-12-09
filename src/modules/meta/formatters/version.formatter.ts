import type { VersionOutput } from "@/modules/meta/schemas/version.schema.ts";

export function formatVersion(output: VersionOutput): readonly string[] {
  return [`orch ${output.version} (protocol ${output.protocol})`];
}
