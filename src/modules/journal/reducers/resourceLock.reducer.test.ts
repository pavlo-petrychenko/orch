import { describe, expect, test } from "bun:test";

import type { Lock } from "@/modules/journal/entities/resourceLock.entity.ts";
import type { DomainEvent } from "@/modules/journal/schemas/domainEvent.schema.ts";
import type {
  DomainState,
  OutboxEffect,
  ReduceResult,
  TimerEffect,
} from "@/modules/journal/types/journal.typedefs.ts";
import { emptyState } from "@/modules/journal/utils/domainState.utils.ts";

import {
  reduceAgentLeft,
  reduceLockExpired,
  reduceLockReleased,
  reduceLockRequested,
} from "./resourceLock.reducer.ts";

const MINUTE = 60_000;
const T = 1_700_000_000_000;

type Requested = Extract<DomainEvent, { type: "LockRequested" }>;

function request(agent: string, ttlMin = 30, reason = `${agent} needs it`): Requested {
  return {
    type: "LockRequested",
    orchestratorId: "o1",
    name: "prod",
    agentId: `id-${agent}`,
    agentName: agent,
    reason,
    ttlMs: ttlMin * MINUTE,
  };
}

function lockOf(state: DomainState): Lock {
  const lock = state.locks.get("o1/prod");
  if (lock === undefined) throw new Error("no lock");
  return lock;
}

function timers(result: ReduceResult): readonly TimerEffect[] {
  return result.effects.filter((e): e is TimerEffect => e.kind === "timer");
}

function rows(result: ReduceResult): readonly OutboxEffect[] {
  return result.effects.filter((e): e is OutboxEffect => e.kind === "outbox");
}

/** Applies each request at the time given, as the log would. */
function queued(...steps: readonly (readonly [Requested, number])[]): DomainState {
  let state = emptyState();
  steps.forEach(([event, at], index) => {
    state = reduceLockRequested(state, event, { seq: index + 1, now: at }).state;
  });
  return state;
}

describe("asking for a lock", () => {
  test("a free one is held at once, with an expiry timer for this holder's version", () => {
    const result = reduceLockRequested(emptyState(), request("lane", 30), {
      seq: 5,
      now: T,
    });

    expect(lockOf(result.state)).toMatchObject({
      holder: {
        agentId: "id-lane",
        agentName: "lane",
        since: T,
        expiresAt: T + 30 * MINUTE,
        ttlMs: 30 * MINUTE,
      },
      queue: [],
      version: 1,
    });
    expect(timers(result)).toEqual([
      {
        kind: "timer",
        timerKind: "lock.expiry",
        dueAt: T + 30 * MINUTE,
        entity: "lock:o1/prod",
        entityVersion: 1,
        event: { type: "LockExpiryDue", orchestratorId: "o1", name: "prod" },
      },
    ]);
    expect(rows(result)).toEqual([]);
  });

  test("a held one puts the asker in line, in order, without changing the holder's version", () => {
    const state = queued(
      [request("lane"), T],
      [request("api"), T + 1],
      [request("docs"), T + 2],
    );

    expect(lockOf(state).holder?.agentName).toBe("lane");
    expect(lockOf(state).queue.map((waiter) => waiter.agentName)).toEqual([
      "api",
      "docs",
    ]);
    expect(lockOf(state).version).toBe(1);
  });

  test("the holder asking again, or a waiter asking again, changes nothing", () => {
    const state = queued([request("lane"), T], [request("api"), T + 1]);

    const holder = reduceLockRequested(state, request("lane", 90), {
      seq: 9,
      now: T + 5,
    });
    const waiter = reduceLockRequested(state, request("api", 90), { seq: 9, now: T + 5 });

    expect(holder.state).toBe(state);
    expect(waiter.state).toBe(state);
  });
});

describe("a release hands the lock on", () => {
  test("to the first in line, with a new version, a new expiry for its own ttl and a notice to deliver", () => {
    const state = queued(
      [request("lane", 30), T],
      [request("api", 10, "migrate"), T + 1],
    );

    const result = reduceLockReleased(
      state,
      { type: "LockReleased", orchestratorId: "o1", name: "prod", agentId: "id-lane" },
      { seq: 20, now: T + 5 * MINUTE },
    );

    expect(lockOf(result.state)).toMatchObject({
      holder: {
        agentId: "id-api",
        reason: "migrate",
        since: T + 5 * MINUTE,
        expiresAt: T + 15 * MINUTE,
      },
      queue: [],
      version: 2,
    });
    expect(timers(result)).toMatchObject([{ dueAt: T + 15 * MINUTE, entityVersion: 2 }]);
    expect(rows(result)).toEqual([
      {
        kind: "outbox",
        channel: "deliver_message",
        target: "agent:id-api",
        payload: { kind: "message", messageId: "ms-20-0" },
        nextAt: T + 5 * MINUTE,
      },
    ]);
    expect(result.state.messages.get("ms-20-0")).toMatchObject({
      kind: "notice",
      route: "direct",
      fromAgentId: null,
      fromName: "orch",
      toAgentId: "id-api",
    });
    expect(result.state.messages.get("ms-20-0")?.text).toContain(
      'lock "prod" is yours now (migrate), for 10m',
    );
  });

  test("with nobody in line the lock is free, with no timer and no notice", () => {
    const state = queued([request("lane"), T]);

    const result = reduceLockReleased(
      state,
      { type: "LockReleased", orchestratorId: "o1", name: "prod", agentId: "id-lane" },
      { seq: 2, now: T + 1 },
    );

    expect(lockOf(result.state)).toMatchObject({ holder: null, queue: [], version: 2 });
    expect(result.effects).toEqual([]);
  });

  test("a waiter that leaves the line does not change the holder or its version", () => {
    const state = queued(
      [request("lane"), T],
      [request("api"), T + 1],
      [request("docs"), T + 2],
    );

    const result = reduceLockReleased(
      state,
      { type: "LockReleased", orchestratorId: "o1", name: "prod", agentId: "id-api" },
      { seq: 9, now: T + 9 },
    );

    expect(lockOf(result.state).queue.map((waiter) => waiter.agentName)).toEqual([
      "docs",
    ]);
    expect(lockOf(result.state)).toMatchObject({
      holder: { agentName: "lane" },
      version: 1,
    });
    expect(result.effects).toEqual([]);
  });

  test("an agent that neither holds nor waits, or a lock that does not exist, changes nothing", () => {
    const state = queued([request("lane"), T]);

    const stranger = reduceLockReleased(
      state,
      { type: "LockReleased", orchestratorId: "o1", name: "prod", agentId: "id-x" },
      { seq: 2, now: T },
    );
    const missing = reduceLockReleased(
      state,
      { type: "LockReleased", orchestratorId: "o1", name: "stage", agentId: "id-lane" },
      { seq: 2, now: T },
    );

    expect(stranger.state).toBe(state);
    expect(missing.state).toBe(state);
  });
});

describe("a lock that runs out", () => {
  const expiry: Extract<DomainEvent, { type: "LockExpiryDue" }> = {
    type: "LockExpiryDue",
    orchestratorId: "o1",
    name: "prod",
  };

  test("tells the old holder, and hands over to the next, in the order: old holder first", () => {
    const state = queued([request("lane", 30), T], [request("api", 10), T + 1]);

    const result = reduceLockExpired(state, expiry, { seq: 30, now: T + 30 * MINUTE });

    expect(lockOf(result.state).holder?.agentId).toBe("id-api");
    expect(result.state.messages.get("ms-30-0")).toMatchObject({
      toAgentId: "id-lane",
      kind: "notice",
    });
    expect(result.state.messages.get("ms-30-0")?.text).toContain("ran out after 30m");
    expect(result.state.messages.get("ms-30-1")).toMatchObject({ toAgentId: "id-api" });
    expect(rows(result).map((row) => row.target)).toEqual([
      "agent:id-lane",
      "agent:id-api",
    ]);
  });

  test("with nobody in line only the old holder is told, and the lock is free", () => {
    const state = queued([request("lane", 30), T]);

    const result = reduceLockExpired(state, expiry, { seq: 30, now: T + 30 * MINUTE });

    expect(lockOf(result.state).holder).toBeNull();
    expect(rows(result)).toHaveLength(1);
    expect(timers(result)).toEqual([]);
  });

  test("a timer that fires before the time is up, or on a free lock, does nothing", () => {
    const held = queued([request("lane", 30), T]);
    const free = reduceLockReleased(
      held,
      { type: "LockReleased", orchestratorId: "o1", name: "prod", agentId: "id-lane" },
      { seq: 2, now: T },
    ).state;

    const early = reduceLockExpired(held, expiry, { seq: 3, now: T + 29 * MINUTE });
    const afterFree = reduceLockExpired(free, expiry, { seq: 3, now: T + 40 * MINUTE });

    expect(early.state).toBe(held);
    expect(afterFree.state).toBe(free);
  });
});

describe("an agent that is gone", () => {
  test("gives up the lock it holds (the next is told) and the places it had in line", () => {
    const state = queued(
      [request("lane"), T],
      [request("api"), T + 1],
      [request("docs"), T + 2],
    );

    const holderGone = reduceAgentLeft(state, "id-lane", { seq: 8, now: T + 10 });
    const waiterGone = reduceAgentLeft(state, "id-api", { seq: 8, now: T + 10 });
    const stranger = reduceAgentLeft(state, "id-x", { seq: 8, now: T + 10 });

    expect(lockOf(holderGone.state).holder?.agentName).toBe("api");
    expect(lockOf(holderGone.state).queue.map((waiter) => waiter.agentName)).toEqual([
      "docs",
    ]);
    expect(rows(holderGone).map((row) => row.target)).toEqual(["agent:id-api"]);
    expect(lockOf(waiterGone.state).queue.map((waiter) => waiter.agentName)).toEqual([
      "docs",
    ]);
    expect(stranger.state).toBe(state);
    expect(stranger.effects).toEqual([]);
  });

  test("covers every lock it is in", () => {
    let state = queued([request("lane"), T], [request("api"), T + 1]);
    state = reduceLockRequested(
      state,
      { ...request("lane"), name: "stage", agentId: "id-api", agentName: "api" },
      { seq: 5, now: T + 2 },
    ).state;
    state = reduceLockRequested(
      state,
      { ...request("lane"), name: "stage" },
      { seq: 6, now: T + 3 },
    ).state;

    const result = reduceAgentLeft(state, "id-api", { seq: 9, now: T + 20 });

    expect(result.state.locks.get("o1/prod")?.queue).toEqual([]);
    expect(result.state.locks.get("o1/stage")).toMatchObject({
      holder: { agentName: "lane" },
      queue: [],
    });
  });
});
