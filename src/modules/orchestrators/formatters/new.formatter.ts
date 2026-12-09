import type { ArgsError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { flagValue, hasFlag } from "@/core/utils/args.utils.ts";
import { ORCHESTRATOR_MODELS } from "@/modules/orchestrators/constants/orchestrators.constants.ts";
import type { NewInput, NewOutput } from "@/modules/orchestrators/schemas/new.schema.ts";
import { isOrchestratorModel } from "@/modules/orchestrators/utils/modelFlag.utils.ts";

/** Every value of a flag that may repeat. */
function flagValues(tokens: readonly string[], flag: string): readonly string[] {
  return tokens.flatMap((token, index) => {
    const next = tokens[index + 1];
    return token === flag && next !== undefined ? [next] : [];
  });
}

/** `new <name> --workspace <id|dir> [--scope <repo>]... [--model opus|fable]` */
export function newArgs(tokens: readonly string[]): Result<NewInput, ArgsError> {
  const name = tokens[0];
  if (name === undefined || name.startsWith("--")) {
    return { ok: false, error: { message: "give the orchestrator's name first" } };
  }
  const workspace = flagValue(tokens, "--workspace");
  if (workspace === null) {
    return { ok: false, error: { message: "--workspace is required" } };
  }
  const scope = [...flagValues(tokens, "--scope")];
  const model = flagValue(tokens, "--model");
  if (model === null && !hasFlag(tokens, "--model")) {
    return { ok: true, value: { name, workspace, scope } };
  }
  if (model === null || !isOrchestratorModel(model)) {
    return {
      ok: false,
      error: {
        message: `--model is ${ORCHESTRATOR_MODELS.join(" or ")}, not "${model ?? ""}"`,
      },
    };
  }
  return { ok: true, value: { name, workspace, scope, model } };
}

export function formatNew(output: NewOutput): readonly string[] {
  const where = output.started
    ? `running in ${output.terminal ?? "?"}`
    : `not started yet (${output.error ?? "unknown"}); orch keeps trying`;
  return [
    `orchestrator ${output.name} (${output.orchestratorId}) ${where}`,
    `home ${output.home}`,
    `workspace ${output.workspace}`,
    `session ${output.sessionId}`,
  ];
}
