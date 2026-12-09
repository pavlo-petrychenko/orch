import { expect, test } from "bun:test";

import type { Wake } from "@/modules/journal/entities/wake.entity.ts";

import {
  chainOf,
  emptyState,
  entityOfEvent,
  openWakesOf,
  pendingWakesOf,
  withWakes,
} from "./domainState.utils.ts";

const wake = (
  id: string,
  createdAt: number,
  deliveredAt: number | null,
  ackedAt: number | null,
): Wake => ({
  id,
  orchestratorId: "o1",
  reason: "done",
  entity: `agent:${id}`,
  entityVersion: 1,
  body: "",
  createdAt,
  deliveredAt,
  ackedAt,
  sends: 0,
  version: 1,
});

test("open wakes are the unacked ones by age; pending ones were never delivered", () => {
  const state = withWakes(emptyState(), [
    wake("wk-3", 30, null, null),
    wake("wk-1", 10, 15, null),
    wake("wk-2", 20, 25, 26),
  ]);

  expect(openWakesOf(state, "o1").map((open) => open.id)).toEqual(["wk-1", "wk-3"]);
  expect(pendingWakesOf(state, "o1").map((open) => open.id)).toEqual(["wk-3"]);
  expect(openWakesOf(state, "o2")).toEqual([]);
});

test("a chain never stored reads as idle at version 0", () => {
  expect(chainOf(emptyState(), "o1")).toMatchObject({
    startedAt: null,
    step: 0,
    version: 0,
  });
});

test("each event names the entity it is about", () => {
  expect([
    entityOfEvent({ type: "WakesAcked", wakeIds: ["wk-1"] }),
    entityOfEvent({ type: "TerminalBusy", terminalId: "t1" }),
    entityOfEvent({ type: "WakeChainDue", orchestratorId: "o1" }),
  ]).toEqual(["wake:wk-1", "terminal:t1", "orch:o1"]);
});
