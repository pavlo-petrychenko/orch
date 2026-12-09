import type { ArgsError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { flagValue } from "@/core/utils/args.utils.ts";
import { formatDurationMs } from "@/core/utils/duration.utils.ts";
import type {
  WakeMeInput,
  WakeMeOutput,
} from "@/modules/timers/schemas/wakeMe.schema.ts";

type WakeMeArgs = { in?: string; at?: string; reason: string; orchestrator?: string };

/** `wake_me --in 10m --reason "check CI" [--orchestrator billing]`, or `--at <ISO time>`. */
export function wakeMeArgs(tokens: readonly string[]): Result<WakeMeInput, ArgsError> {
  const reason = flagValue(tokens, "--reason");
  if (reason === null) return { ok: false, error: { message: "--reason is required" } };
  const args: WakeMeArgs = { reason };
  const inValue = flagValue(tokens, "--in");
  const atValue = flagValue(tokens, "--at");
  const orchestrator = flagValue(tokens, "--orchestrator");
  if (inValue !== null) args.in = inValue;
  if (atValue !== null) args.at = atValue;
  if (orchestrator !== null) args.orchestrator = orchestrator;
  return { ok: true, value: args };
}

export function formatWakeMe(output: WakeMeOutput): readonly string[] {
  const who =
    output.orchestrator === null
      ? "no orchestrator (log only)"
      : `orchestrator ${output.orchestrator}`;
  return [
    `timer ${output.timerId} fires in ${formatDurationMs(output.inMs)} (${new Date(output.dueAt).toISOString()}) for ${who}`,
  ];
}
