import { expect, test } from "bun:test";

import type { QueueEvent } from "@/modules/journal/entities/queueEvent.entity.ts";
import { makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";

import { QueueEventRepository } from "./queueEvent.repository.ts";

const EVENT: QueueEvent = {
  id: "ev1",
  kind: "permission",
  priority: 2,
  title: "Run rm",
  line: "wants to delete the cache",
  blocks: [{ type: "code", text: "rm -rf cache" }],
  orchestratorId: "o1",
  agentId: "a1",
  terminalId: "t1",
  createdBy: "hook",
  dedupeKey: "perm:a1:Bash:rm",
  permission: {
    toolName: "Bash",
    toolInput: { command: "rm -rf cache" },
    suggestions: [{ type: "addRules" }],
  },
  plan: null,
  state: "answered",
  version: 3,
  snoozedUntil: 90,
  staleAt: 70,
  staleRemoveAt: 80,
  answer: {
    action: "allow",
    option: null,
    text: null,
    by: "person",
    at: 50,
    deliveredAt: 60,
    via: "hook",
  },
  resolution: { by: "hook", reason: "delivered", at: 60 },
  asks: [
    { id: "m1", from: "person", to: "agent", text: "why?", at: 55, deliveredAt: null },
  ],
  pings: 1,
  lastPingAt: 40,
  touchedAt: 30,
  createdAt: 10,
  updatedAt: 60,
};

function setup() {
  const { ctx, database } = makeJournalHarness();
  database.run(
    "INSERT INTO orchestrators (id, name, created_at, updated_at) VALUES ('o1', 'billing', 0, 0)",
    [],
  );
  return { database, events: new QueueEventRepository(ctx) };
}

test("an event round-trips through its row, every column and JSON field", () => {
  const { events } = setup();

  events.save(EVENT);

  expect(events.byId("ev1")).toEqual(EVENT);
  expect(events.byId("nope")).toBeNull();
});

test("saving again updates what changes; the agent that owns it follows, the kind does not", () => {
  const { events } = setup();
  events.save(EVENT);

  events.save({
    ...EVENT,
    state: "resolved",
    version: 4,
    title: "Renamed",
    kind: "general",
    agentId: null,
  });

  expect(events.byId("ev1")).toMatchObject({
    state: "resolved",
    version: 4,
    title: "Renamed",
    kind: "permission",
    agentId: null,
  });
});

test("the queue is the live events, by priority then age, for all or one orchestrator", () => {
  const { database, events } = setup();
  database.run(
    "INSERT INTO orchestrators (id, name, created_at, updated_at) VALUES ('o2', 'kin', 0, 0)",
    [],
  );
  events.save({ ...EVENT, id: "a", priority: 2, createdAt: 1, state: "open" });
  events.save({
    ...EVENT,
    id: "b",
    priority: 1,
    createdAt: 5,
    state: "stale",
    dedupeKey: null,
  });
  events.save({
    ...EVENT,
    id: "c",
    priority: 1,
    createdAt: 2,
    state: "snoozed",
    dedupeKey: null,
  });
  events.save({
    ...EVENT,
    id: "d",
    priority: 1,
    createdAt: 3,
    state: "resolved",
    dedupeKey: null,
  });
  events.save({
    ...EVENT,
    id: "e",
    priority: 3,
    createdAt: 4,
    state: "open",
    orchestratorId: "o2",
    dedupeKey: null,
  });

  expect(events.live(null).map((event) => event.id)).toEqual(["c", "b", "a", "e"]);
  expect(events.live("o2").map((event) => event.id)).toEqual(["e"]);
});

test("lookups by dedupe key, agent and terminal see only live events", () => {
  const { events } = setup();
  events.save({ ...EVENT, id: "a", state: "open", createdAt: 1 });
  events.save({ ...EVENT, id: "b", state: "resolved", createdAt: 2 });
  events.save({
    ...EVENT,
    id: "c",
    state: "open",
    agentId: null,
    terminalId: "t9",
    dedupeKey: null,
    createdAt: 3,
  });

  expect(events.liveByDedupeKey("perm:a1:Bash:rm")?.id).toBe("a");
  expect(events.liveByDedupeKey("other")).toBeNull();
  expect(events.liveOfAgent("a1").map((event) => event.id)).toEqual(["a"]);
  expect(events.liveOfOrchestratorTerminal("t9").map((event) => event.id)).toEqual(["c"]);
  expect(events.liveOfOrchestratorTerminal("t1")).toEqual([]);
});

test("the digest reads the open P3 events; Activity reads the finished ones, newest first", () => {
  const { events } = setup();
  events.save({
    ...EVENT,
    id: "a",
    priority: 3,
    state: "open",
    dedupeKey: null,
    createdAt: 2,
  });
  events.save({ ...EVENT, id: "b", priority: 3, state: "snoozed", dedupeKey: null });
  events.save({
    ...EVENT,
    id: "c",
    priority: 3,
    state: "open",
    dedupeKey: null,
    createdAt: 1,
  });
  events.save({ ...EVENT, id: "d", state: "resolved", updatedAt: 100, dedupeKey: null });
  events.save({ ...EVENT, id: "e", state: "expired", updatedAt: 200, dedupeKey: null });
  events.save({ ...EVENT, id: "f", state: "resolved", updatedAt: 10, dedupeKey: null });

  expect(events.openOfPriority(3).map((event) => event.id)).toEqual(["c", "a"]);
  expect(events.finishedSince(50, 10).map((event) => event.id)).toEqual(["e", "d"]);
  expect(events.finishedSince(0, 1).map((event) => event.id)).toEqual(["e"]);
  expect(events.changedSince(100).map((event) => event.id)).toEqual(["d", "e"]);
});

test("an unreadable column, kind or state is read as a safe default, never a crash", () => {
  const { database, events } = setup();
  events.save(EVENT);

  database.exec("PRAGMA ignore_check_constraints = ON");
  database.run(
    "UPDATE queue_events SET kind = 'odd', state = 'odd', created_by = 'odd', priority = 9, blocks = '[1]', permission = '{bad', answer = '5', resolution = '[]', asks = '{}'",
    [],
  );

  expect(events.byId("ev1")).toMatchObject({
    kind: "general",
    state: "expired",
    createdBy: "agent",
    priority: 3,
    blocks: [],
    permission: null,
    answer: null,
    resolution: null,
    asks: [],
  });
});

const PLAN = {
  reviewId: "r1",
  planId: "p-1",
  projectKey: "repo.p-1",
  version: 2,
  url: "http://localhost:4620/?review=r1",
  status: "pending",
} as const;

test("a plan round-trips, and an unreadable plan column reads as no plan", () => {
  const { database, events } = setup();
  events.save({ ...EVENT, id: "p", kind: "plan_review", plan: PLAN, state: "open" });
  events.save({ ...EVENT, id: "q", dedupeKey: null, state: "open" });
  database.run("UPDATE queue_events SET plan = '{\"reviewId\":1}' WHERE id = 'q'", []);

  expect(events.byId("p")?.plan).toEqual(PLAN);
  expect(events.byId("q")?.plan).toBeNull();
});

test("the newest event of a dedupe key is found even when it is finished", () => {
  const { events } = setup();
  events.save({
    ...EVENT,
    id: "a",
    dedupeKey: "plan:p-1",
    state: "resolved",
    createdAt: 1,
  });
  events.save({
    ...EVENT,
    id: "b",
    dedupeKey: "plan:p-1",
    state: "resolved",
    createdAt: 2,
  });

  expect(events.latestByDedupeKey("plan:p-1")?.id).toBe("b");
  expect(events.liveByDedupeKey("plan:p-1")).toBeNull();
  expect(events.latestByDedupeKey("plan:none")).toBeNull();
});
