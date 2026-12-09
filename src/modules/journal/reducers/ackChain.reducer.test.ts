import { describe, expect, test } from "bun:test";

import type { DomainState, Effect } from "@/modules/journal/types/journal.typedefs.ts";
import { timingsFrom } from "@/modules/journal/utils/chainSchedule.utils.ts";
import {
  emptyState,
  withOrchestrator,
} from "@/modules/journal/utils/domainState.utils.ts";
import { configFrom } from "@/testing/fixtures/journal.fixture.ts";

import {
  ackWakes,
  advanceChain,
  fireWakeMe,
  flushWakes,
  raiseWake,
  requestWakeMe,
  type WakeStep,
} from "./ackChain.reducer.ts";
import { reduceOrchestratorClosed } from "./orchestrator.reducer.ts";

const MIN = 60_000;
const timings = timingsFrom(configFrom({}).wakes);
const at = (seq: number, now: number): WakeStep => ({ seq, now, timings });

const registered: DomainState = withOrchestrator(emptyState(), {
  id: "o1",
  name: "billing",
  terminalId: "t1",
  managed: null,
  archivedAt: null,
  closedAt: null,
  startFailure: null,
  version: 1,
  createdAt: 0,
  updatedAt: 0,
});

function raise(state: DomainState, seq: number, now: number, entity = `agent:a${seq}`) {
  return raiseWake(
    state,
    { orchestratorId: "o1", entity, entityVersion: 1, reason: "done", body: `b${seq}` },
    at(seq, now),
  );
}

function kinds(effects: readonly Effect[]): readonly string[] {
  return effects.map((effect) =>
    effect.kind === "timer" ? effect.timerKind : effect.channel,
  );
}

describe("raiseWake", () => {
  test("a closed orchestrator takes no new wake", () => {
    const closed = reduceOrchestratorClosed(registered, "o1", 5).state;

    expect(raise(closed, 1, 10).state).toBe(closed);
  });

  test("the first pending wake schedules the flush at the end of the coalescing window", () => {
    const raised = raise(registered, 3, 1000);

    expect(raised.state.wakes.get("wk-3")?.version).toBe(1);
    expect(raised.effects).toEqual([
      {
        kind: "timer",
        timerKind: "wake.flush",
        dueAt: 6000,
        entity: "wake:wk-3",
        entityVersion: 1,
        event: { type: "WakesFlushDue", orchestratorId: "o1" },
      },
    ]);
  });

  test("a second wake joins the batch, a duplicate and an unknown orchestrator change nothing", () => {
    const first = raise(registered, 3, 1000).state;

    expect(raise(first, 4, 2000).effects).toEqual([]);
    expect(raise(first, 5, 2000, "agent:a3").state).toBe(first);
    expect(raise(emptyState(), 6, 0).state.wakes.size).toBe(0);
  });
});

describe("flushWakes and advanceChain", () => {
  const flushed = flushWakes(
    raise(raise(registered, 3, 0).state, 4, 1000).state,
    "o1",
    at(5, 5000),
  );

  test("the flush sends every pending wake as one batch and starts the chain", () => {
    expect(kinds(flushed.effects)).toEqual(["wake", "wake.chain"]);
    expect(flushed.effects[0]).toMatchObject({ payload: { wakeIds: ["wk-3", "wk-4"] } });
    expect(flushed.effects[1]).toMatchObject({ dueAt: 5000 + 2 * MIN, entityVersion: 1 });
    expect(flushWakes(flushed.state, "o1", at(6, 6000)).effects).toEqual([]);
  });

  test("resends at 2 and 4 minutes, pings Telegram once at 6, then resends every 15", () => {
    let state = flushed.state;
    const seen: string[] = [];
    for (const minute of [2, 4, 6, 21, 36]) {
      const advanced = advanceChain(state, "o1", at(10 + minute, 5000 + minute * MIN));
      state = advanced.state;
      seen.push(`${minute}:${kinds(advanced.effects).join("+")}`);
    }

    expect(seen).toEqual([
      "2:wake+wake.chain",
      "4:wake+wake.chain",
      "6:telegram+wake.chain",
      "21:wake+wake.chain",
      "36:wake+wake.chain",
    ]);
    expect(state.chains.get("o1")?.pings).toBe(1);
  });

  test("a chain timer that fires late jumps to now and still pings", () => {
    const late = advanceChain(flushed.state, "o1", at(9, 5000 + 7 * MIN));

    expect(kinds(late.effects)).toEqual(["telegram", "wake.chain"]);
    expect(late.effects[0]).toMatchObject({
      payload: { kind: "not_answering", name: "billing", wakeCount: 2, oldestAt: 0 },
    });
    expect(late.state.chains.get("o1")?.step).toBe(3);
  });

  test("a chain with nothing open resets instead of advancing", () => {
    const acked = ackWakes(flushed.state, ["wk-3", "wk-4"], at(9, 6000)).state;

    expect(acked.chains.get("o1")?.startedAt).toBeNull();
    expect(advanceChain(acked, "o1", at(10, 2 * MIN)).effects).toEqual([]);
  });
});

describe("ackWakes", () => {
  test("acking a delivered wake resets the chain and is idempotent", () => {
    const flushed = flushWakes(raise(registered, 3, 0).state, "o1", at(4, 5000)).state;
    const acked = ackWakes(flushed, ["wk-3"], at(5, 3 * MIN));

    expect(acked.state.wakes.get("wk-3")?.ackedAt).toBe(3 * MIN);
    expect(acked.state.chains.get("o1")?.version).toBe(2);
    expect(ackWakes(acked.state, ["wk-3", "wk-99"], at(6, 4 * MIN)).state).toBe(
      acked.state,
    );
  });

  test("acking the wake that anchored the flush gives the next pending wake its own", () => {
    const pending = raise(raise(registered, 3, 0).state, 4, 1000).state;
    const acked = ackWakes(pending, ["wk-3"], at(5, 2000));

    expect(acked.effects).toMatchObject([
      { timerKind: "wake.flush", entity: "wake:wk-4" },
    ]);
  });
});

test("wake_me asks for a timer and raises a wake when it fires", () => {
  const requested = requestWakeMe(registered, "o1", "check CI", 9000, at(7, 0));
  const fired = fireWakeMe(registered, "o1", "check CI", 7, at(8, 9000));

  expect(requested.effects).toMatchObject([
    { timerKind: "wake_me", dueAt: 9000, entity: "wakeme:7", entityVersion: 0 },
  ]);
  expect(fired.state.wakes.get("wk-8")).toMatchObject({
    reason: "wake_me",
    body: "check CI",
  });
  expect(fireWakeMe(registered, null, "x", 7, at(8, 9000)).state).toBe(registered);
});
