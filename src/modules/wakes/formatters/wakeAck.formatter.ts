import type { ArgsError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import type {
  WakeAckInput,
  WakeAckOutput,
} from "@/modules/wakes/schemas/wakeAck.schema.ts";

/** `wake_ack wk-12 wk-13`. */
export function wakeAckArgs(tokens: readonly string[]): Result<WakeAckInput, ArgsError> {
  if (tokens.length === 0)
    return { ok: false, error: { message: "give the wake ids to ack" } };
  return { ok: true, value: { ids: [...tokens] } };
}

export function formatWakeAck(output: WakeAckOutput): readonly string[] {
  const lines = [`acked ${output.acked.length}: ${output.acked.join(" ") || "-"}`];
  if (output.unknown.length > 0) lines.push(`unknown: ${output.unknown.join(" ")}`);
  return lines;
}
