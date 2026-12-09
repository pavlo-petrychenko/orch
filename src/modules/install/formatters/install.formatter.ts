import type { ArgsError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { flagValue, hasFlag } from "@/core/utils/args.utils.ts";
import type {
  InstallInput,
  InstallOutput,
} from "@/modules/install/schemas/install.schema.ts";

/** `install [--settings-file P] [--mcp-file P] [--binary P] [--launchd [--launchd-dir D]] [--remove]` */
export function installArgs(tokens: readonly string[]): Result<InstallInput, ArgsError> {
  const value: InstallInput = {
    settingsFile: flagValue(tokens, "--settings-file"),
    mcpFile: flagValue(tokens, "--mcp-file"),
    binary: flagValue(tokens, "--binary"),
    launchd: hasFlag(tokens, "--launchd"),
    launchdDir: flagValue(tokens, "--launchd-dir"),
    remove: hasFlag(tokens, "--remove"),
  };
  return { ok: true, value };
}

export function formatInstall(output: InstallOutput): readonly string[] {
  return [`${output.action}:`, ...output.changes.map((change) => `  ${change}`)];
}
