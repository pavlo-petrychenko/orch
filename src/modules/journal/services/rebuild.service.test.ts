import { expect, test } from "bun:test";

import { LEGACY_PERSON_ID } from "@/modules/journal/constants/journal.constants.ts";
import { ProjectionsRepository } from "@/modules/journal/repositories/projections.repository.ts";
import { QueueEventRepository } from "@/modules/journal/repositories/queueEvent.repository.ts";
import type { DomainEvent } from "@/modules/journal/schemas/domainEvent.schema.ts";
import { makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";

import { AppendService } from "./append.service.ts";
import { RebuildService } from "./rebuild.service.ts";

test("a rebuild replays the log into the same projections and schedules nothing new", () => {
  const { ctx, database, clock } = makeJournalHarness();
  const appender = new AppendService(ctx);
  appender.append(
    {
      type: "OrchestratorRegistered",
      orchestratorId: "o1",
      name: "billing",
      terminalId: "t1",
    },
    "t",
  );
  appender.append(
    {
      type: "WakeRaised",
      orchestratorId: "o1",
      entity: "agent:a",
      entityVersion: 1,
      reason: "done",
      body: "x",
    },
    "t",
  );
  clock.advanceMs(5000);
  appender.append({ type: "WakesFlushDue", orchestratorId: "o1" }, "t");
  appender.append({ type: "TerminalAtRest", terminalId: "t1" }, "t");
  const projections = new ProjectionsRepository(ctx);
  const before = { wakes: projections.openWakes("o1"), chain: projections.chain("o1") };
  const timers = database.query("SELECT count(*) AS n FROM timers", []);
  database.run("UPDATE wakes SET sends = 99", []);

  const counts = new RebuildService(ctx).rebuild();

  expect(counts).toEqual({
    events: 4,
    orchestrators: 1,
    wakes: 1,
    chains: 1,
    terminals: 1,
    agents: 0,
    queueEvents: 0,
  });
  expect({ wakes: projections.openWakes("o1"), chain: projections.chain("o1") }).toEqual(
    before,
  );
  expect(database.query("SELECT count(*) AS n FROM timers", [])).toEqual(timers);
});

test("a rebuild restores the queue events from the log, answers and Ask thread included", () => {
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
  appender.append(
    {
      type: "EventCreated",
      eventId: "ev1",
      kind: "question",
      priority: 2,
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
  appender.append(
    {
      type: "EventAsked",
      eventId: "ev1",
      message: { id: "m1", from: "person", to: "orchestrator", text: "why?" },
    },
    "t",
  );
  appender.append(
    {
      type: "EventAnswered",
      eventId: "ev1",
      answer: { action: "answer", option: "A", text: null, by: "person" },
    },
    "t",
  );
  const before = database.query("SELECT * FROM queue_events", []);
  database.run("UPDATE queue_events SET state = 'open', asks = '[]', answer = NULL", []);

  const counts = new RebuildService(ctx).rebuild();

  expect(counts.queueEvents).toBe(1);
  expect(database.query("SELECT * FROM queue_events", [])).toEqual(before);
});

test("a rebuild replays an old log that names the person by the legacy id", () => {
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
  appender.append(
    {
      type: "EventCreated",
      eventId: "ev1",
      kind: "question",
      priority: 2,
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
  /** A line as an older orch wrote it: the same payload, the person under the legacy id. */
  const oldLine = ({ type, ...payload }: DomainEvent): void => {
    database.run(
      "INSERT INTO events (at, type, entity, source, payload) VALUES (1, ?, 'event:ev1', 't', ?)",
      [type, JSON.stringify(payload).replaceAll('"person"', `"${LEGACY_PERSON_ID}"`)],
    );
  };
  oldLine({
    type: "EventAsked",
    eventId: "ev1",
    message: { id: "m1", from: "person", to: "orchestrator", text: "why?" },
  });
  oldLine({
    type: "EventAnswered",
    eventId: "ev1",
    answer: { action: "answer", option: "A", text: null, by: "person" },
  });
  oldLine({ type: "EventResolved", eventId: "ev1", by: "person", reason: "done" });

  expect(new RebuildService(ctx).rebuild().queueEvents).toBe(1);

  const event = new QueueEventRepository(ctx).byId("ev1");
  expect(event?.asks).toMatchObject([{ from: "person", to: "orchestrator" }]);
  expect(event?.answer?.by).toBe("person");
  expect(event?.resolution?.by).toBe("person");
  expect(
    database.query<{ n: number }>(
      "SELECT count(*) AS n FROM events WHERE payload LIKE ?",
      [`%"${LEGACY_PERSON_ID}"%`],
    ),
  ).toEqual([{ n: 3 }]);
});

test("a rebuild restores messages, grants and locks, queue and expiry hand-over included", () => {
  const { ctx, database, clock } = makeJournalHarness();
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
  appender.append(
    {
      type: "MessageSent",
      orchestratorId: "o1",
      route: "direct",
      fromAgentId: "a1",
      fromName: "lane",
      toAgentId: "a2",
      toName: "api",
      text: "ping",
    },
    "t",
  );
  appender.append(
    {
      type: "GrantRecorded",
      orchestratorId: "o1",
      agentId: "a1",
      agentName: "lane",
      what: "deploy",
      scope: null,
      until: null,
    },
    "t",
  );
  for (const [agentId, agentName] of [
    ["a1", "lane"],
    ["a2", "api"],
  ] as const) {
    appender.append(
      {
        type: "LockRequested",
        orchestratorId: "o1",
        name: "prod",
        agentId,
        agentName,
        reason: "deploy",
        ttlMs: 60_000,
      },
      "t",
    );
  }
  clock.advanceMs(60_000);
  appender.append({ type: "LockExpiryDue", orchestratorId: "o1", name: "prod" }, "t");
  const tables = ["messages", "grants", "locks"] as const;
  const read = () =>
    tables.map((table) => database.query(`SELECT * FROM ${table} ORDER BY 1, 2`, []));
  const before = read();
  database.run("UPDATE locks SET holder = NULL, queue = '[]'", []);
  database.run("DELETE FROM grants", []);

  new RebuildService(ctx).rebuild();

  expect(read()).toEqual(before);
  expect(database.query("SELECT holder FROM locks", [])).not.toEqual([{ holder: null }]);
});
