import { ORCH_SENDER } from "@/modules/journal/constants/journal.constants.ts";
import type { Message } from "@/modules/journal/entities/message.entity.ts";
import { type Lock, lockKey } from "@/modules/journal/entities/resourceLock.entity.ts";
import type { DomainEvent } from "@/modules/journal/schemas/domainEvent.schema.ts";
import type {
  DomainState,
  Effect,
  ReduceResult,
  TimerEffect,
} from "@/modules/journal/types/journal.typedefs.ts";
import { withLock, withMessages } from "@/modules/journal/utils/domainState.utils.ts";
import { entityKey } from "@/modules/journal/utils/entityKey.utils.ts";
import {
  lockExpiredText,
  lockGrantedText,
} from "@/modules/journal/utils/messageText.utils.ts";

import { deliveryRow } from "./messaging.reducer.ts";

type Requested = Extract<DomainEvent, { type: "LockRequested" }>;
type Released = Extract<DomainEvent, { type: "LockReleased" }>;
type Expiry = Extract<DomainEvent, { type: "LockExpiryDue" }>;

/** When the reduction happens, and which event it is: the ids of the notices it writes
 * derive from the sequence number. */
export type LockStep = { readonly seq: number; readonly now: number };

function unchanged(state: DomainState): ReduceResult {
  return { state, effects: [] };
}

function free(orchestratorId: string, name: string, now: number): Lock {
  return { orchestratorId, name, holder: null, queue: [], version: 0, updatedAt: now };
}

function expiryTimer(lock: Lock): TimerEffect {
  return {
    kind: "timer",
    timerKind: "lock.expiry",
    dueAt: lock.holder?.expiresAt ?? 0,
    entity: entityKey("lock", lockKey(lock.orchestratorId, lock.name)),
    entityVersion: lock.version,
    event: {
      type: "LockExpiryDue",
      orchestratorId: lock.orchestratorId,
      name: lock.name,
    },
  };
}

function notice(
  lock: Lock,
  step: LockStep,
  index: number,
  to: { readonly agentId: string; readonly agentName: string },
  text: string,
): Message {
  return {
    id: `ms-${step.seq}-${index}`,
    orchestratorId: lock.orchestratorId,
    kind: "notice",
    route: "direct",
    fromAgentId: null,
    fromName: ORCH_SENDER,
    toAgentId: to.agentId,
    toName: to.agentName,
    text,
    createdAt: step.now,
    deliveredAt: null,
    via: null,
  };
}

/** The lock with its first waiter as holder, or free when nobody is in line. Every
 * change of holder is a new version, so the old holder's expiry timer goes stale. */
function promoted(lock: Lock, step: LockStep): Lock {
  const next = lock.queue[0];
  return {
    ...lock,
    holder:
      next === undefined
        ? null
        : {
            agentId: next.agentId,
            agentName: next.agentName,
            reason: next.reason,
            since: step.now,
            expiresAt: step.now + next.ttlMs,
            ttlMs: next.ttlMs,
          },
    queue: lock.queue.slice(1),
    version: lock.version + 1,
    updatedAt: step.now,
  };
}

/** Stores the lock and the notices written with it; a holder gets its expiry timer and
 * every notice its delivery. */
function settled(
  state: DomainState,
  lock: Lock,
  notices: readonly Message[],
  step: LockStep,
): ReduceResult {
  const effects: Effect[] = [
    ...(lock.holder === null ? [] : [expiryTimer(lock)]),
    ...notices.map((message) => deliveryRow(message, step.now)),
  ];
  return { state: withMessages(withLock(state, lock), notices), effects };
}

/** The holder is gone: the first in line has the lock and is told. `told` are the
 * notices the old holder gets first. */
function handOver(
  state: DomainState,
  lock: Lock,
  step: LockStep,
  told: readonly Message[],
): ReduceResult {
  const next = promoted(lock, step);
  const granted =
    next.holder === null
      ? []
      : [
          notice(
            next,
            step,
            told.length,
            next.holder,
            lockGrantedText(
              next.name,
              next.holder.reason,
              next.holder.expiresAt,
              next.holder.ttlMs,
            ),
          ),
        ];
  return settled(state, next, [...told, ...granted], step);
}

/** Free: the asker holds it from now. Held by another: it joins the line, once. Already
 * the holder or already in line: nothing changes. */
export function reduceLockRequested(
  state: DomainState,
  event: Requested,
  step: LockStep,
): ReduceResult {
  const found = state.locks.get(lockKey(event.orchestratorId, event.name));
  const lock = found ?? free(event.orchestratorId, event.name, step.now);
  if (lock.holder?.agentId === event.agentId) return unchanged(state);
  if (lock.queue.some((waiter) => waiter.agentId === event.agentId)) {
    return unchanged(state);
  }
  const waiter = {
    agentId: event.agentId,
    agentName: event.agentName,
    reason: event.reason,
    since: step.now,
    ttlMs: event.ttlMs,
  };
  if (lock.holder !== null) {
    const queued: Lock = {
      ...lock,
      queue: [...lock.queue, waiter],
      updatedAt: step.now,
    };
    return { state: withLock(state, queued), effects: [] };
  }
  return settled(state, promoted({ ...lock, queue: [waiter] }, step), [], step);
}

/** The holder gives it up (the next in line has it), or a waiter leaves the line. */
export function reduceLockReleased(
  state: DomainState,
  event: Released,
  step: LockStep,
): ReduceResult {
  const lock = state.locks.get(lockKey(event.orchestratorId, event.name));
  if (lock === undefined) return unchanged(state);
  return leave(state, lock, event.agentId, step);
}

/** An agent that is gone gives up every lock it holds and every place in line. */
export function reduceAgentLeft(
  state: DomainState,
  agentId: string,
  step: LockStep,
): ReduceResult {
  return [...state.locks.values()].reduce<ReduceResult>((done, lock) => {
    const current = done.state.locks.get(lockKey(lock.orchestratorId, lock.name));
    if (current === undefined) return done;
    const next = leave(done.state, current, agentId, step);
    return { state: next.state, effects: [...done.effects, ...next.effects] };
  }, unchanged(state));
}

function leave(
  state: DomainState,
  lock: Lock,
  agentId: string,
  step: LockStep,
): ReduceResult {
  if (lock.holder?.agentId === agentId) return handOver(state, lock, step, []);
  if (lock.queue.some((waiter) => waiter.agentId === agentId)) {
    const shorter: Lock = {
      ...lock,
      queue: lock.queue.filter((waiter) => waiter.agentId !== agentId),
      updatedAt: step.now,
    };
    return { state: withLock(state, shorter), effects: [] };
  }
  return unchanged(state);
}

/** The holder's time is up: it is told, and the next in line has the lock. A timer that
 * fired early (the holder changed meanwhile) finds nothing to take back. */
export function reduceLockExpired(
  state: DomainState,
  event: Expiry,
  step: LockStep,
): ReduceResult {
  const lock = state.locks.get(lockKey(event.orchestratorId, event.name));
  const holder = lock?.holder ?? null;
  if (lock === undefined || holder === null || holder.expiresAt > step.now) {
    return unchanged(state);
  }
  const told = notice(lock, step, 0, holder, lockExpiredText(lock.name, holder.ttlMs));
  return handOver(state, lock, step, [told]);
}
