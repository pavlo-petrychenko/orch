import type { ArgsError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import type {
  ReassignEventsInput,
  ReassignEventsOutput,
} from "@/modules/agents/schemas/reassignEvents.schema.ts";

/** `admin reassign-events <from agent> <to agent>`. */
export function reassignEventsArgs(
  tokens: readonly string[],
): Result<ReassignEventsInput, ArgsError> {
  const [from, to, extra] = tokens.filter((token) => !token.startsWith("--"));
  if (from === undefined || to === undefined || extra !== undefined) {
    return { ok: false, error: { message: "expected <from agent> <to agent>" } };
  }
  return { ok: true, value: { from, to } };
}

export function formatReassignEvents(output: ReassignEventsOutput): readonly string[] {
  return [`moved ${output.moved} live event(s) from ${output.from} to ${output.to}`];
}
