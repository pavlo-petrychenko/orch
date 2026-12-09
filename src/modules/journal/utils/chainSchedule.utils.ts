import type { Config } from "@/core/schemas/config.schema.ts";
import {
  MAX_CHAIN_STEPS,
  MS_PER_HOUR,
  MS_PER_MINUTE,
  MS_PER_SECOND,
} from "@/modules/journal/constants/journal.constants.ts";
import type {
  ChainStepAction,
  JournalTimings,
  WakeTimings,
} from "@/modules/journal/types/journal.typedefs.ts";

export function timingsFrom(wakes: Config["wakes"]): WakeTimings {
  return {
    coalesceMs: wakes.coalesceS * MS_PER_SECOND,
    resendOffsetsMs: wakes.resendAfterMin.map((minutes) => minutes * MS_PER_MINUTE),
    telegramAfterMs: wakes.telegramAfterMin * MS_PER_MINUTE,
    repeatEveryMs: wakes.repeatEveryMin * MS_PER_MINUTE,
  };
}

/** Every timing the root reducer needs, from the live config. */
export function journalTimingsFrom(config: Config): JournalTimings {
  return {
    ...timingsFrom(config.wakes),
    personActiveMs: config.agents.personActiveMin * MS_PER_MINUTE,
    backgroundDefaultMs: config.agents.backgroundDefaultMin * MS_PER_MINUTE,
    worktreeTimeoutMs: config.agents.worktreeTimeoutMin * MS_PER_MINUTE,
    spawnMs: config.agents.spawnS * MS_PER_SECOND,
    pingAfterMs: {
      1: config.telegram.p1AfterMin * MS_PER_MINUTE,
      2: config.telegram.p2AfterMin * MS_PER_MINUTE,
      3: null,
    },
    maxPings: config.telegram.maxPings,
    staleGeneralMs: config.events.staleGeneralH * MS_PER_HOUR,
    staleOtherMs: config.events.staleOtherH * MS_PER_HOUR,
    removeAfterMs: config.events.removeAfterH * MS_PER_HOUR,
    handedBackWakeMs: config.events.handedBackWakeH * MS_PER_HOUR,
  };
}

/** The step at which the chain pings Telegram: right after the last resend. */
export function telegramStep(timings: WakeTimings): number {
  return timings.resendOffsetsMs.length + 1;
}

/** How long after the first unacked delivery step `step` is due. Step 0 is that
 * delivery; then the resends, the Telegram ping, and a resend every `repeatEvery`. */
export function chainStepOffsetMs(step: number, timings: WakeTimings): number {
  if (step <= 0) return 0;
  const ping = telegramStep(timings);
  if (step < ping) return timings.resendOffsetsMs[step - 1] ?? 0;
  return timings.telegramAfterMs + (step - ping) * timings.repeatEveryMs;
}

export function chainStepAction(step: number, timings: WakeTimings): ChainStepAction {
  return step === telegramStep(timings) ? "telegram" : "resend";
}

/** The step a chain should be at `elapsedMs` after it started, never below `floor`.
 * A timer that fires late (the machine slept) jumps to the current step instead of
 * replaying every missed one. */
export function chainStepAt(
  elapsedMs: number,
  floor: number,
  timings: WakeTimings,
): number {
  let step = floor;
  while (step < MAX_CHAIN_STEPS && chainStepOffsetMs(step + 1, timings) <= elapsedMs) {
    step += 1;
  }
  return step;
}
