import type { ArgsError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import type {
  UiActionInput,
  UiActionOutput,
} from "@/modules/ui/schemas/uiAction.schema.ts";

/** Every word goes through as it is; the command behind the verb reads them. */
export function uiActionArgs(
  tokens: readonly string[],
): Result<UiActionInput, ArgsError> {
  return { ok: true, value: { args: [...tokens] } };
}

export function formatUiAction(output: UiActionOutput): readonly string[] {
  return [JSON.stringify(output)];
}
