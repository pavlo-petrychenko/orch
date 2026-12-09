import { ORCHESTRATOR_MODELS } from "@/modules/orchestrators/constants/orchestrators.constants.ts";

const MODEL_FLAG = "--model";
const MODEL_PREFIX = `${MODEL_FLAG}=`;

export type OrchestratorModel = (typeof ORCHESTRATOR_MODELS)[number];

export function isOrchestratorModel(value: string): value is OrchestratorModel {
  return ORCHESTRATOR_MODELS.some((model) => model === value);
}

/** `args` with its `--model` choice replaced by `model`, in the same place, and every
 * other flag kept; appended when `args` names no model. */
export function withModel(args: readonly string[], model: OrchestratorModel): string[] {
  const out: string[] = [];
  let placed = false;
  const place = (): void => {
    if (!placed) out.push(MODEL_FLAG, model);
    placed = true;
  };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] ?? "";
    if (arg === MODEL_FLAG) {
      index += 1;
      place();
    } else if (arg.startsWith(MODEL_PREFIX)) {
      place();
    } else {
      out.push(arg);
    }
  }
  place();
  return out;
}

/** The model a claude command line picks, as written; null when it picks none. The last
 * one wins, as it does for claude. */
export function modelOf(flags: readonly string[]): string | null {
  let model: string | null = null;
  flags.forEach((flag, index) => {
    if (flag === MODEL_FLAG) model = flags[index + 1] ?? model;
    else if (flag.startsWith(MODEL_PREFIX)) model = flag.slice(MODEL_PREFIX.length);
  });
  return model;
}
