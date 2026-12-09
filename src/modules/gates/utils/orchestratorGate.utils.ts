import type { JsonValue } from "@/core/types/json.typedefs.ts";
import {
  BASH_TOOL,
  CRON_CREATE_TOOL,
  ORCHESTRATOR_DENY_REASON,
  WAITING_COMMANDS,
} from "@/modules/gates/constants/gates.constants.ts";
import { BashInputSchema } from "@/modules/gates/schemas/toolInput.schema.ts";

function waitsInBackground(toolInput: JsonValue): boolean {
  const bash = BashInputSchema.safeParse(toolInput);
  if (!bash.success || bash.data.run_in_background !== true) return false;
  const command = bash.data.command ?? "";
  return WAITING_COMMANDS.some((pattern) => pattern.test(command));
}

/** Why the orchestrator may not make this call, or null to allow it. The orchestrator
 * must never wait inside its own turn: a background sleep or poll, or a session cron
 * would leave it deaf to orch's wakes. A long `plan_review_check` is allowed: Claude Code
 * moves it to the background after ~2 min, and it returns at once on the person's "Ask agent"
 * comment or decision, which orch does not wake the orchestrator for. */
export function orchestratorToolDenial(
  toolName: string,
  toolInput: JsonValue,
): string | null {
  if (toolName === CRON_CREATE_TOOL) return ORCHESTRATOR_DENY_REASON;
  if (toolName === BASH_TOOL && waitsInBackground(toolInput)) {
    return ORCHESTRATOR_DENY_REASON;
  }
  return null;
}
