import type { ArgsError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { flagValue, hasFlag } from "@/core/utils/args.utils.ts";
import type {
  EventAskReplyInput,
  EventAskReplyOutput,
} from "@/modules/events/schemas/eventAskReply.schema.ts";
import type {
  EventWaitInput,
  EventWaitOutput,
} from "@/modules/events/schemas/eventWait.schema.ts";

/** `ask-reply <event> [--working] <text...>`: the words need no quotes. */
export function askReplyArgs(
  tokens: readonly string[],
): Result<EventAskReplyInput, ArgsError> {
  const [id, ...words] = tokens.filter((token) => token !== "--working");
  const text = words.join(" ").trim();
  if (id === undefined || text === "") {
    return {
      ok: false,
      error: { message: 'usage: orch ask-reply <event> [--working] "<text>"' },
    };
  }
  return hasFlag(tokens, "--working")
    ? { ok: true, value: { id, text, working: true } }
    : { ok: true, value: { id, text } };
}

export function formatAskReply(output: EventAskReplyOutput): readonly string[] {
  return [`${output.id} ${output.askId}: ${output.note}`];
}

/** `event-wait <event> [--timeout <seconds>]`. */
export function eventWaitArgs(
  tokens: readonly string[],
): Result<EventWaitInput, ArgsError> {
  const timeout = flagValue(tokens, "--timeout");
  const id = tokens.find((token) => !token.startsWith("--") && token !== timeout);
  const usage = {
    ok: false as const,
    error: { message: "usage: orch event-wait <event> [--timeout <seconds>]" },
  };
  if (id === undefined) return usage;
  if (timeout === null) return { ok: true, value: { id } };
  const seconds = Number(timeout);
  return Number.isFinite(seconds) && seconds > 0
    ? { ok: true, value: { id, timeout: seconds } }
    : usage;
}

/** What the wait ended with, in the words the MCP tool's result carries. */
export function formatEventWait(output: EventWaitOutput): readonly string[] {
  return [`${output.id} ${output.status} (${output.state}): ${output.message}`];
}
