import type { ArgsError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import type {
  EventResolveInput,
  EventResolveOutput,
} from "@/modules/events/schemas/eventResolve.schema.ts";

/** `resolve <event> [reason...]`. */
export function eventResolveArgs(
  tokens: readonly string[],
): Result<EventResolveInput, ArgsError> {
  const [id, ...words] = tokens;
  if (id === undefined) {
    return { ok: false, error: { message: "usage: orch resolve <event> [reason]" } };
  }
  const reason = words.join(" ").trim();
  return { ok: true, value: reason === "" ? { id } : { id, reason } };
}

export function formatEventResolve(output: EventResolveOutput): readonly string[] {
  return [`${output.id} ${output.state} by ${output.by}: ${output.reason}`];
}
