import type { ArgsError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { flagValue } from "@/core/utils/args.utils.ts";
import { shortTime } from "@/modules/journal/index.ts";
import type {
  GrantsListInput,
  GrantsListOutput,
  GrantView,
} from "@/modules/messaging/schemas/grant.schema.ts";

/** `grants [--agent <name>]`. */
export function grantsListArgs(
  tokens: readonly string[],
): Result<GrantsListInput, ArgsError> {
  const agent = flagValue(tokens, "--agent");
  if (tokens.some((token) => !token.startsWith("--") && token !== agent)) {
    return { ok: false, error: { message: "usage: orch grants [--agent <name>]" } };
  }
  return { ok: true, value: agent === null ? {} : { agent } };
}

function line(grant: GrantView): string {
  const scope = grant.scope === null ? "" : ` [${grant.scope}]`;
  const until = grant.until === null ? "" : `, until ${shortTime(grant.until)}`;
  return `${grant.id} ${grant.orchestrator}/${grant.agent}: ${grant.what}${scope}${until}`;
}

export function formatGrantsList(output: GrantsListOutput): readonly string[] {
  return output.grants.length === 0 ? ["no grants in force"] : output.grants.map(line);
}
