import type { ArgsError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import type {
  AgentMessageInput,
  AgentMessageOutput,
} from "@/modules/messaging/schemas/agentMessage.schema.ts";

/** `message <to> <words...>`: the words need no quotes. */
export function messageArgs(
  tokens: readonly string[],
): Result<AgentMessageInput, ArgsError> {
  const [to, ...words] = tokens;
  const text = words.join(" ").trim();
  if (to === undefined || text === "") {
    return { ok: false, error: { message: 'usage: orch message <to> "<text>"' } };
  }
  return { ok: true, value: { to, text } };
}

export function formatAgentMessage(output: AgentMessageOutput): readonly string[] {
  return [`${output.id} ${output.from} -> ${output.to}: ${output.message}`];
}
