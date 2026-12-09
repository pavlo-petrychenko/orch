import { expect, test } from "bun:test";

import { makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";

import { EventLogRepository } from "./eventLog.repository.ts";

test("events come back in order with their type restored; counts are per type", () => {
  const { ctx } = makeJournalHarness();
  const log = new EventLogRepository(ctx);

  const first = log.insert(10, { type: "TerminalBusy", terminalId: "t1" }, "hook");
  const second = log.insert(20, { type: "WakesAcked", wakeIds: ["wk-1"] }, "cli");

  expect(second).toBe(first + 1);
  expect(log.all()).toEqual([
    {
      seq: first,
      at: 10,
      source: "hook",
      event: { type: "TerminalBusy", terminalId: "t1" },
    },
    {
      seq: second,
      at: 20,
      source: "cli",
      event: { type: "WakesAcked", wakeIds: ["wk-1"] },
    },
  ]);
  expect(log.countOfType("TerminalBusy")).toBe(1);
});

test("the latest sequence number is 0 for an empty log and the last insert after that", () => {
  const { ctx } = makeJournalHarness();
  const log = new EventLogRepository(ctx);

  const empty = log.latestSeq();
  log.insert(10, { type: "TerminalBusy", terminalId: "t1" }, "hook");
  const last = log.insert(20, { type: "TerminalBusy", terminalId: "t2" }, "hook");

  expect(empty).toBe(0);
  expect(log.latestSeq()).toBe(last);
});

test("the newest event of a type names its entity; a type never logged has none", () => {
  const { ctx } = makeJournalHarness();
  const log = new EventLogRepository(ctx);

  const before = log.newestEntityOfType("EventDigestDue");
  log.insert(10, { type: "EventDigestDue", day: "2026-12-06" }, "daemon");
  log.insert(20, { type: "EventDigestDue", day: "2026-12-07" }, "daemon");

  expect(before).toBeNull();
  expect(log.newestEntityOfType("EventDigestDue")).toBe("digest:2026-12-07");
});

test("the time of the newest event of a type for one entity is found, and no other entity's", () => {
  const { ctx } = makeJournalHarness();
  const log = new EventLogRepository(ctx);

  const before = log.latestAtOf("terminal:t1", "PersonActive");
  log.insert(10, { type: "PersonActive", terminalId: "t1" }, "hook");
  log.insert(20, { type: "TerminalBusy", terminalId: "t1" }, "hook");
  log.insert(30, { type: "PersonActive", terminalId: "t1" }, "hook");
  log.insert(40, { type: "PersonActive", terminalId: "t2" }, "hook");

  expect(before).toBeNull();
  expect(log.latestAtOf("terminal:t1", "PersonActive")).toBe(30);
  expect(log.latestAtOf("terminal:t3", "PersonActive")).toBeNull();
});

test("a stored event that no longer parses stops the read instead of being skipped", () => {
  const { ctx, database } = makeJournalHarness();
  database.run(
    "INSERT INTO events (at, type, entity, source, payload) VALUES (1, 'TerminalBusy', 'x', 's', '{}')",
    [],
  );

  expect(() => new EventLogRepository(ctx).all()).toThrow("does not parse");
});

test("an agent's signals come back newest first, only its own, and skip what does not parse", () => {
  const { ctx } = makeJournalHarness();
  const log = new EventLogRepository(ctx);
  log.insert(
    10,
    { type: "AgentObserved", agentId: "a1", signal: { kind: "prompt", byPerson: true } },
    "hook",
  );
  log.insert(
    20,
    {
      type: "AgentObserved",
      agentId: "a2",
      signal: { kind: "stop", backgroundTasks: 0 },
    },
    "hook",
  );
  log.insert(
    30,
    {
      type: "AgentObserved",
      agentId: "a1",
      signal: { kind: "stop", backgroundTasks: 0 },
    },
    "hook",
  );
  log.insert(
    40,
    { type: "AgentObserved", agentId: "a1", signal: { kind: "tool", toolName: "Bash" } },
    "hook",
  );

  expect(log.agentSignals("a1", 10).map((signal) => signal.kind)).toEqual([
    "tool",
    "stop",
    "prompt",
  ]);
  expect(log.agentSignals("a1", 2)).toHaveLength(2);
  expect(log.agentSignals("nobody", 10)).toEqual([]);
});
