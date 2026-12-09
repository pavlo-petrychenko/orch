import type { ArgsError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { flagValue } from "@/core/utils/args.utils.ts";
import {
  CLOSE_AGENT_MODES,
  type CloseOrchestratorInput,
  type CloseOrchestratorOutput,
} from "@/modules/orchestrators/schemas/closeOrchestrator.schema.ts";

/** `close-orchestrator <name> [--agents release|close]` */
export function closeOrchestratorArgs(
  tokens: readonly string[],
): Result<CloseOrchestratorInput, ArgsError> {
  const name = tokens[0];
  if (name === undefined || name.startsWith("--")) {
    return { ok: false, error: { message: "give the orchestrator's name" } };
  }
  const mode = flagValue(tokens, "--agents") ?? "release";
  const agents = CLOSE_AGENT_MODES.find((known) => known === mode);
  if (agents === undefined) {
    return { ok: false, error: { message: "--agents is release or close" } };
  }
  return { ok: true, value: { name, agents } };
}

export function formatCloseOrchestrator(
  output: CloseOrchestratorOutput,
): readonly string[] {
  if (output.alreadyClosed) return [`orchestrator ${output.name} is closed already`];
  const agents = output.agents.length === 0 ? "no live agents" : output.agents.join(", ");
  return [
    `closed orchestrator ${output.name} (${output.orchestratorId})`,
    `agents: ${agents}`,
    `transcript ${output.transcript ?? "not archived"}`,
    `${output.wakesAcked} wake(s) acked, ${output.timersCancelled} timer(s) cancelled`,
    ...output.notes,
  ];
}
