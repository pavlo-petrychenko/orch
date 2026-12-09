import { expect, test } from "bun:test";

import { ProjectionsRepository } from "@/modules/journal/repositories/projections.repository.ts";
import { makeJournalHarness, T0 } from "@/testing/fixtures/journal.fixture.ts";

import { AppendService } from "./append.service.ts";

test("one append writes the event, the changed entities and the effects with seq-based ids", () => {
  const { ctx, database } = makeJournalHarness();
  const appender = new AppendService(ctx);

  appender.append(
    {
      type: "OrchestratorRegistered",
      orchestratorId: "o1",
      name: "billing",
      terminalId: "t1",
    },
    "test",
  );
  const raised = appender.append(
    {
      type: "WakeRaised",
      orchestratorId: "o1",
      entity: "agent:a",
      entityVersion: 1,
      reason: "done",
      body: "x",
    },
    "test",
  );

  expect(raised.seq).toBe(2);
  expect(raised.timerIds).toEqual(["tm-2-0"]);
  expect(new ProjectionsRepository(ctx).openWakes("o1")).toMatchObject([
    { id: "wk-2", createdAt: T0, version: 1 },
  ]);
  expect(database.query("SELECT id, due_at FROM timers", [])).toEqual([
    { id: "tm-2-0", due_at: T0 + 5000 },
  ]);
});

test("a failing write rolls back the event too", () => {
  const { ctx, database } = makeJournalHarness();
  const appender = new AppendService(ctx);
  appender.append(
    {
      type: "OrchestratorRegistered",
      orchestratorId: "o1",
      name: "billing",
      terminalId: null,
    },
    "t",
  );
  database.exec("DROP TABLE wakes");

  expect(() =>
    appender.append(
      {
        type: "WakeRaised",
        orchestratorId: "o1",
        entity: "agent:a",
        entityVersion: 1,
        reason: "r",
        body: "",
      },
      "t",
    ),
  ).toThrow();
  expect(database.query("SELECT count(*) AS n FROM events", [])).toEqual([{ n: 1 }]);
});

test("a created and started orchestrator reads back with everything a restart needs", () => {
  const { ctx } = makeJournalHarness();
  const appender = new AppendService(ctx);
  const launch = {
    command: ["claude"],
    flags: ["--add-dir", "/h/o"],
    cwd: "/ws",
    env: { CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD: "1" },
  };

  appender.append(
    {
      type: "OrchestratorCreated",
      orchestratorId: "o1",
      name: "billing",
      home: "/h/o",
      workspace: "/ws",
      scope: ["/ws/r"],
      sessionId: "u1",
      launch,
    },
    "test",
  );
  const projections = new ProjectionsRepository(ctx);
  const before = projections.orchestratorByName("billing");
  appender.append(
    {
      type: "OrchestratorStarted",
      orchestratorId: "o1",
      terminalId: "t1",
      spaceId: "sp1",
      argv: ["claude", "--session-id", "u1"],
    },
    "test",
  );
  appender.append({ type: "OrchestratorArchived", orchestratorId: "o1" }, "test");

  expect(before).toMatchObject({
    terminalId: null,
    managed: { spaceId: null, argv: null },
  });
  expect(projections.orchestratorByName("billing")).toEqual({
    id: "o1",
    name: "billing",
    terminalId: "t1",
    managed: {
      home: "/h/o",
      workspace: "/ws",
      scope: ["/ws/r"],
      sessionId: "u1",
      launch,
      spaceId: "sp1",
      argv: ["claude", "--session-id", "u1"],
    },
    archivedAt: T0,
    closedAt: null,
    startFailure: null,
    version: 3,
    createdAt: T0,
    updatedAt: T0,
  });
});

test("a spawn, its start and its close reach the agent through the slice loader", () => {
  const { ctx, database } = makeJournalHarness();
  const appender = new AppendService(ctx);
  appender.append(
    {
      type: "OrchestratorRegistered",
      orchestratorId: "o1",
      name: "billing",
      terminalId: "t1",
    },
    "test",
  );
  appender.append(
    {
      type: "AgentSpawnRequested",
      agentId: "a1",
      orchestratorId: "o1",
      name: "lane",
      spawn: {
        repo: "/r",
        worktree: "/r-lane",
        branch: "lane",
        base: "HEAD",
        services: "",
        briefPath: "/b.md",
      },
    },
    "test",
  );
  appender.append(
    {
      type: "AgentStarted",
      agentId: "a1",
      terminalId: "t2",
      spaceId: "sp2",
      sessionId: "u2",
      launch: { command: ["claude"], flags: [], cwd: "/r-lane", env: {} },
      argv: ["claude", "--session-id", "u2"],
    },
    "test",
  );
  appender.append({ type: "AgentClosed", agentId: "a1", archivePath: null }, "test");

  expect(database.query("SELECT channel, target FROM outbox", [])).toEqual([
    { channel: "worktree_job", target: "a1" },
  ]);
  expect(
    database.query("SELECT state, terminal_id, space_id, closed_at FROM agents", []),
  ).toEqual([{ state: "closed", terminal_id: "t2", space_id: "sp2", closed_at: T0 }]);
});

test("a queue event is written with its timers, and a stale timer of an older version is dropped", () => {
  const { ctx, database } = makeJournalHarness();
  const appender = new AppendService(ctx);
  appender.append(
    {
      type: "OrchestratorRegistered",
      orchestratorId: "o1",
      name: "billing",
      terminalId: null,
    },
    "t",
  );

  const created = appender.append(
    {
      type: "EventCreated",
      eventId: "ev1",
      kind: "question",
      priority: 1,
      title: "Which?",
      line: "pick",
      blocks: [{ type: "text", text: "pick" }],
      orchestratorId: "o1",
      agentId: null,
      terminalId: "t1",
      createdBy: "orchestrator",
      dedupeKey: null,
      permission: null,
    },
    "t",
  );
  const answered = appender.append(
    {
      type: "EventAnswered",
      eventId: "ev1",
      answer: { action: "answer", option: "A", text: null, by: "person" },
    },
    "t",
  );

  expect(created.timerIds).toHaveLength(2);
  expect(answered.outboxIds).toEqual(["ob-3-0"]);
  expect(
    database.query("SELECT state, version FROM queue_events WHERE id = 'ev1'", []),
  ).toEqual([{ state: "answered", version: 2 }]);
  expect(database.query("SELECT channel, target FROM outbox", [])).toEqual([
    { channel: "deliver_message", target: "orch:o1" },
  ]);
});
