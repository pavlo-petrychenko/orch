import type { RestState } from "@/modules/journal/entities/terminalRest.entity.ts";
import type {
  DomainState,
  ReduceResult,
} from "@/modules/journal/types/journal.typedefs.ts";
import { withTerminal } from "@/modules/journal/utils/domainState.utils.ts";

/** A repeat of the state a terminal is already in changes nothing. */
export function reduceTerminalRest(
  state: DomainState,
  terminalId: string,
  rest: RestState,
  now: number,
): ReduceResult {
  const existing = state.terminals.get(terminalId);
  if (existing?.state === rest) return { state, effects: [] };
  return {
    state: withTerminal(state, {
      terminalId,
      state: rest,
      changedAt: now,
      version: (existing?.version ?? 0) + 1,
    }),
    effects: [],
  };
}
