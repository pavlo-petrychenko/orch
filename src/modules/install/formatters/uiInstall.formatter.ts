import type { ArgsError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { flagValue, hasFlag } from "@/core/utils/args.utils.ts";
import type {
  UiInstallInput,
  UiInstallOutput,
} from "@/modules/install/schemas/uiInstall.schema.ts";

/** `ui install [--herdr-home <dir>] [--binary <path>] [--remove]` */
export function uiInstallArgs(
  tokens: readonly string[],
): Result<UiInstallInput, ArgsError> {
  return {
    ok: true,
    value: {
      herdrHome: flagValue(tokens, "--herdr-home"),
      binary: flagValue(tokens, "--binary"),
      remove: hasFlag(tokens, "--remove"),
    },
  };
}

export function formatUiInstall(output: UiInstallOutput): readonly string[] {
  return [
    `${output.action} in ${output.herdrHome}:`,
    ...output.changes.map((change) => `  ${change}`),
  ];
}
