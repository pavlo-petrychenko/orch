import {
  TELEGRAM_DEFAULT_TARGET,
  WAKE_ME_REASON,
} from "@/modules/journal/constants/journal.constants.ts";
import type { Wake } from "@/modules/journal/entities/wake.entity.ts";
import type { WakeChain } from "@/modules/journal/entities/wakeChain.entity.ts";
import type {
  TelegramPayload,
  WakeBatchPayload,
} from "@/modules/journal/schemas/domainEvent.schema.ts";
import type {
  DomainState,
  Effect,
  ReduceResult,
  TimerEffect,
  WakeTimings,
} from "@/modules/journal/types/journal.typedefs.ts";
import {
  chainStepAction,
  chainStepAt,
  chainStepOffsetMs,
  telegramStep,
} from "@/modules/journal/utils/chainSchedule.utils.ts";
import {
  chainOf,
  openWakesOf,
  pendingWakesOf,
  withChain,
  withWakes,
} from "@/modules/journal/utils/domainState.utils.ts";
import { entityKey } from "@/modules/journal/utils/entityKey.utils.ts";

/** What every wake reduction needs besides the state: the event's sequence number
 * (ids derive from it, so a rebuild makes the same ids), its time and the timings. */
export type WakeStep = {
  readonly seq: number;
  readonly now: number;
  readonly timings: WakeTimings;
};

export type RaiseInput = {
  readonly orchestratorId: string;
  readonly entity: string;
  readonly entityVersion: number;
  readonly reason: string;
  readonly body: string;
};

function unchanged(state: DomainState): ReduceResult {
  return { state, effects: [] };
}

function flushTimer(anchor: Wake, step: WakeStep): TimerEffect {
  return {
    kind: "timer",
    timerKind: "wake.flush",
    dueAt: Math.max(step.now, anchor.createdAt + step.timings.coalesceMs),
    entity: entityKey("wake", anchor.id),
    entityVersion: anchor.version,
    event: { type: "WakesFlushDue", orchestratorId: anchor.orchestratorId },
  };
}

function chainTimer(chain: WakeChain, step: WakeStep): TimerEffect {
  return {
    kind: "timer",
    timerKind: "wake.chain",
    dueAt:
      (chain.startedAt ?? step.now) + chainStepOffsetMs(chain.step + 1, step.timings),
    entity: entityKey("chain", chain.orchestratorId),
    entityVersion: chain.version,
    event: { type: "WakeChainDue", orchestratorId: chain.orchestratorId },
  };
}

/** Marks the wakes as carried by one more batch and queues that batch for delivery. */
function dispatch(
  state: DomainState,
  orchestratorId: string,
  wakes: readonly Wake[],
  step: WakeStep,
): ReduceResult {
  const sent = wakes.map((wake) => ({
    ...wake,
    deliveredAt: wake.deliveredAt ?? step.now,
    sends: wake.sends + 1,
    version: wake.version + 1,
  }));
  const payload: WakeBatchPayload = {
    orchestratorId,
    wakeIds: sent.map((wake) => wake.id),
  };
  return {
    state: withWakes(state, sent),
    effects: [
      {
        kind: "outbox",
        channel: "wake",
        target: orchestratorId,
        payload,
        nextAt: step.now,
      },
    ],
  };
}

function resetChain(state: DomainState, chain: WakeChain): DomainState {
  if (chain.startedAt === null) return state;
  return withChain(state, {
    ...chain,
    startedAt: null,
    step: 0,
    pings: 0,
    version: chain.version + 1,
  });
}

/** A new wake joins the pending batch. The first pending wake schedules the flush, so
 * wakes raised within the coalescing window go out as one message. A wake already
 * raised for the same (entity, version) is a duplicate and changes nothing. */
export function raiseWake(
  state: DomainState,
  input: RaiseInput,
  step: WakeStep,
): ReduceResult {
  const target = state.orchestrators.get(input.orchestratorId);
  if (target === undefined || target.closedAt !== null) return unchanged(state);
  const duplicate = [...state.wakes.values()].some(
    (wake) => wake.entity === input.entity && wake.entityVersion === input.entityVersion,
  );
  if (duplicate) return unchanged(state);
  const wake: Wake = {
    id: `wk-${step.seq}`,
    orchestratorId: input.orchestratorId,
    reason: input.reason,
    entity: input.entity,
    entityVersion: input.entityVersion,
    body: input.body,
    createdAt: step.now,
    deliveredAt: null,
    ackedAt: null,
    sends: 0,
    version: 1,
  };
  const next = withWakes(state, [wake]);
  const alone = pendingWakesOf(next, input.orchestratorId).length === 1;
  return { state: next, effects: alone ? [flushTimer(wake, step)] : [] };
}

/** The coalescing window closed: deliver every pending wake as one batch, and start
 * the ack chain if it is not running yet. */
export function flushWakes(
  state: DomainState,
  orchestratorId: string,
  step: WakeStep,
): ReduceResult {
  const pending = pendingWakesOf(state, orchestratorId);
  if (pending.length === 0) return unchanged(state);
  const sent = dispatch(state, orchestratorId, pending, step);
  const chain = chainOf(state, orchestratorId);
  if (chain.startedAt !== null) return sent;
  const started: WakeChain = {
    orchestratorId,
    startedAt: step.now,
    step: 0,
    pings: 0,
    version: chain.version + 1,
  };
  return {
    state: withChain(sent.state, started),
    effects: [...sent.effects, chainTimer(started, step)],
  };
}

/** The next step of the ack chain: resend every open wake, or ping Telegram once. A
 * late timer jumps to the current step and still pings if the ping was skipped. */
export function advanceChain(
  state: DomainState,
  orchestratorId: string,
  step: WakeStep,
): ReduceResult {
  const chain = chainOf(state, orchestratorId);
  if (chain.startedAt === null) return unchanged(state);
  const open = openWakesOf(state, orchestratorId);
  if (open.length === 0) return unchanged(resetChain(state, chain));

  const reached = chainStepAt(step.now - chain.startedAt, chain.step + 1, step.timings);
  const ping = reached >= telegramStep(step.timings) && chain.pings === 0;
  const resend = chainStepAction(reached, step.timings) === "resend";
  const advanced: WakeChain = {
    ...chain,
    step: reached,
    pings: chain.pings + (ping ? 1 : 0),
    version: chain.version + 1,
  };
  const effects: Effect[] = [];
  let next = withChain(state, advanced);
  if (resend) {
    const sent = dispatch(next, orchestratorId, open, step);
    next = sent.state;
    effects.push(...sent.effects);
  }
  const orchestrator = state.orchestrators.get(orchestratorId);
  const oldest = open[0];
  if (ping && orchestrator !== undefined && oldest !== undefined) {
    const payload: TelegramPayload = {
      kind: "not_answering",
      orchestratorId,
      name: orchestrator.name,
      wakeCount: open.length,
      oldestAt: oldest.createdAt,
    };
    effects.push({
      kind: "outbox",
      channel: "telegram",
      target: TELEGRAM_DEFAULT_TARGET,
      payload,
      nextAt: step.now,
    });
  }
  effects.push(chainTimer(advanced, step));
  return { state: next, effects };
}

/** Acking closes wakes. An orchestrator with no delivered wake left open has its
 * chain reset, which makes the pending chain timer stale. If an acked wake was still
 * waiting for its flush, the next pending one gets a flush of its own. */
export function ackWakes(
  state: DomainState,
  wakeIds: readonly string[],
  step: WakeStep,
): ReduceResult {
  const acked = wakeIds.flatMap((id) => {
    const wake = state.wakes.get(id);
    return wake === undefined || wake.ackedAt !== null ? [] : [wake];
  });
  if (acked.length === 0) return unchanged(state);
  let next = withWakes(
    state,
    acked.map((wake) => ({ ...wake, ackedAt: step.now, version: wake.version + 1 })),
  );
  const effects: Effect[] = [];
  for (const orchestratorId of new Set(acked.map((wake) => wake.orchestratorId))) {
    const delivered = openWakesOf(next, orchestratorId).filter(
      (wake) => wake.deliveredAt !== null,
    );
    if (delivered.length === 0) next = resetChain(next, chainOf(next, orchestratorId));
    const ackedPending = acked.some(
      (wake) => wake.orchestratorId === orchestratorId && wake.deliveredAt === null,
    );
    const anchor = pendingWakesOf(next, orchestratorId)[0];
    if (ackedPending && anchor !== undefined) effects.push(flushTimer(anchor, step));
  }
  return { state: next, effects };
}

/** `wake_me` asks for a timer; when it fires, a `WakeMeFired` raises the wake. */
export function requestWakeMe(
  state: DomainState,
  orchestratorId: string | null,
  reason: string,
  dueAt: number,
  step: WakeStep,
): ReduceResult {
  return {
    state,
    effects: [
      {
        kind: "timer",
        timerKind: "wake_me",
        dueAt,
        entity: entityKey("wakeme", String(step.seq)),
        entityVersion: 0,
        event: { type: "WakeMeFired", orchestratorId, reason, requestSeq: step.seq },
      },
    ],
  };
}

export function fireWakeMe(
  state: DomainState,
  orchestratorId: string | null,
  reason: string,
  requestSeq: number,
  step: WakeStep,
): ReduceResult {
  if (orchestratorId === null) return unchanged(state);
  return raiseWake(
    state,
    {
      orchestratorId,
      entity: entityKey("wakeme", String(requestSeq)),
      entityVersion: 0,
      reason: WAKE_ME_REASON,
      body: reason,
    },
    step,
  );
}
