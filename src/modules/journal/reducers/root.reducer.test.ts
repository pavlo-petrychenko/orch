import { expect, test } from "bun:test";

import type { DomainEvent } from "@/modules/journal/schemas/domainEvent.schema.ts";
import type { DomainState } from "@/modules/journal/types/journal.typedefs.ts";
import { journalTimingsFrom } from "@/modules/journal/utils/chainSchedule.utils.ts";
import { emptyState } from "@/modules/journal/utils/domainState.utils.ts";
import { configFrom } from "@/testing/fixtures/journal.fixture.ts";

import { reduce } from "./root.reducer.ts";

const timings = journalTimingsFrom(configFrom({}));

function replay(events: readonly DomainEvent[]): DomainState {
  return events.reduce(
    (state, event, index) =>
      reduce(state, { seq: index + 1, at: index, source: "test", event }, index, timings)
        .state,
    emptyState(),
  );
}

test("every event type reaches its reducer, and the same log always makes the same state", () => {
  const log: readonly DomainEvent[] = [
    {
      type: "OrchestratorRegistered",
      orchestratorId: "o1",
      name: "billing",
      terminalId: "t1",
    },
    { type: "TerminalBusy", terminalId: "t1" },
    { type: "TerminalAtRest", terminalId: "t1" },
    {
      type: "WakeRaised",
      orchestratorId: "o1",
      entity: "agent:a",
      entityVersion: 2,
      reason: "done",
      body: "x",
    },
    { type: "WakeMeRequested", orchestratorId: "o1", reason: "ci", dueAt: 10 },
    { type: "WakeMeFired", orchestratorId: "o1", reason: "ci", requestSeq: 5 },
    { type: "WakesFlushDue", orchestratorId: "o1" },
    { type: "WakeChainDue", orchestratorId: "o1" },
    { type: "WakesAcked", wakeIds: ["wk-4"] },
  ];

  const state = replay(log);

  expect(state).toEqual(replay(log));
  expect(state.terminals.get("t1")).toMatchObject({ state: "at_rest", version: 2 });
  expect([...state.wakes.keys()]).toEqual(["wk-4", "wk-6"]);
  expect(state.wakes.get("wk-4")?.ackedAt).toBe(8);
  expect(state.wakes.get("wk-6")?.sends).toBe(2);
});

test("an event handed back too long wakes its orchestrator once for that version", () => {
  const log: readonly DomainEvent[] = [
    {
      type: "OrchestratorRegistered",
      orchestratorId: "o1",
      name: "billing",
      terminalId: "t1",
    },
    {
      type: "EventCreated",
      eventId: "ev1",
      kind: "question",
      priority: 2,
      title: "One line or two?",
      line: "pick",
      blocks: [{ type: "text", text: "why" }],
      orchestratorId: "o1",
      agentId: null,
      terminalId: "t1",
      createdBy: "orchestrator",
      dedupeKey: null,
      permission: null,
    },
    { type: "EventHandedBack", eventId: "ev1", by: "person" },
    { type: "EventHandBackDue", eventId: "ev1" },
    { type: "EventHandBackDue", eventId: "ev1" },
  ];

  const state = replay(log);
  const wakes = [...state.wakes.values()];

  expect(wakes).toHaveLength(1);
  expect(wakes[0]).toMatchObject({ entity: "event:ev1", reason: "handed_back" });
  expect(wakes[0]?.body).toContain("handed back to you for 24h");
  expect(wakes[0]?.body).toContain("orch_event_update");
});

test("a hand-back wake for an event that was asked again raises nothing", () => {
  const state = replay([
    {
      type: "OrchestratorRegistered",
      orchestratorId: "o1",
      name: "billing",
      terminalId: "t1",
    },
    {
      type: "EventCreated",
      eventId: "ev1",
      kind: "question",
      priority: 2,
      title: "t",
      line: "l",
      blocks: [{ type: "text", text: "why" }],
      orchestratorId: "o1",
      agentId: null,
      terminalId: "t1",
      createdBy: "orchestrator",
      dedupeKey: null,
      permission: null,
    },
    { type: "EventHandedBack", eventId: "ev1", by: "person" },
    {
      type: "EventUpdated",
      eventId: "ev1",
      title: null,
      line: null,
      priority: null,
      blocks: null,
    },
    { type: "EventHandBackDue", eventId: "ev1" },
  ]);

  expect(state.wakes.size).toBe(0);
  expect(state.events.get("ev1")?.state).toBe("open");
});
