import type { ArgsError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { flagValue } from "@/core/utils/args.utils.ts";
import type {
  UiToggleInput,
  UiToggleOutput,
} from "@/modules/ui/schemas/uiToggle.schema.ts";

/** `ui toggle [--herdr-home <dir>]` */
export function uiToggleArgs(
  tokens: readonly string[],
): Result<UiToggleInput, ArgsError> {
  const herdrHome = flagValue(tokens, "--herdr-home");
  const expected = herdrHome === null ? 0 : 2;
  if (tokens.length !== expected) {
    return {
      ok: false,
      error: { message: "usage: orch ui toggle [--herdr-home <dir>]" },
    };
  }
  return { ok: true, value: { herdrHome } };
}

export function formatUiToggle(output: UiToggleOutput): readonly string[] {
  return [`toggled the orch layout in ${output.herdrHome}`];
}
