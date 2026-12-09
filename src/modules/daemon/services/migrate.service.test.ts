import { describe, expect, test } from "bun:test";

import { MIGRATIONS } from "@/modules/daemon/constants/migrations.constants.ts";
import { makeLoggerFake } from "@/testing/fakes/logger.fake.ts";
import { makeSqliteMemory } from "@/testing/fakes/sqlite.fake.ts";
import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";

import { MigrateService } from "./migrate.service.ts";

function tableNames(database: ReturnType<typeof makeSqliteMemory>): readonly string[] {
  return database
    .query<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
      [],
    )
    .map((row) => row.name);
}

describe("MigrateService", () => {
  test("applies every shipped migration to an empty database", () => {
    const logger = makeLoggerFake();
    const database = makeSqliteMemory();

    const result = new MigrateService(makeAppContext({ logger })).migrate(
      database,
      MIGRATIONS,
    );

    expect(result).toEqual({ ok: true, value: { from: 0, to: MIGRATIONS.length } });
    expect(database.getUserVersion()).toBe(MIGRATIONS.length);
    expect(tableNames(database)).toEqual(
      expect.arrayContaining(["events", "meta", "outbox", "timers"]),
    );
    expect(logger.entries.map((entry) => entry.message)).toContain(
      "applied migration 0001_core",
    );
  });

  test("running again applies nothing", () => {
    const database = makeSqliteMemory();
    const service = new MigrateService(makeAppContext());
    service.migrate(database, MIGRATIONS);

    expect(service.migrate(database, MIGRATIONS)).toEqual({
      ok: true,
      value: { from: MIGRATIONS.length, to: MIGRATIONS.length },
    });
  });

  test("applies only the migrations after the stored version", () => {
    const database = makeSqliteMemory();
    const service = new MigrateService(makeAppContext());
    const first = { version: 1, name: "a", sql: "CREATE TABLE a (id INTEGER)" };
    const second = { version: 2, name: "b", sql: "CREATE TABLE b (id INTEGER)" };
    service.migrate(database, [first]);

    const result = service.migrate(database, [first, second]);

    expect(result).toEqual({ ok: true, value: { from: 1, to: 2 } });
    expect(tableNames(database)).toEqual(expect.arrayContaining(["a", "b"]));
  });

  test("a failing migration rolls back and leaves the version where it was", () => {
    const database = makeSqliteMemory();
    const service = new MigrateService(makeAppContext());
    const good = { version: 1, name: "a", sql: "CREATE TABLE a (id INTEGER)" };
    const bad = {
      version: 2,
      name: "b",
      sql: "CREATE TABLE b (id INTEGER); CREATE TABLE a (id INTEGER)",
    };

    const result = service.migrate(database, [good, bad]);

    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.error).toContain("migration b failed");
    expect(database.getUserVersion()).toBe(1);
    expect(tableNames(database)).not.toContain("b");
  });

  test("a database newer than the binary is refused", () => {
    const database = makeSqliteMemory();
    database.setUserVersion(MIGRATIONS.length + 1);

    const result = new MigrateService(makeAppContext()).migrate(database, MIGRATIONS);

    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.error).toContain("upgrade orch");
  });

  test("migrations with a numbering gap are refused before anything runs", () => {
    const database = makeSqliteMemory();
    const result = new MigrateService(makeAppContext()).migrate(database, [
      { version: 2, name: "late", sql: "CREATE TABLE x (id INTEGER)" },
    ]);

    expect(result.ok).toBe(false);
    expect(database.getUserVersion()).toBe(0);
  });

  test("the event log refuses updates and deletes", () => {
    const database = makeSqliteMemory();
    new MigrateService(makeAppContext()).migrate(database, MIGRATIONS);
    database.run(
      "INSERT INTO events (at, type, entity, source, payload) VALUES (1, 'T', 'e', 's', '{}')",
      [],
    );

    expect(() => database.run("UPDATE events SET type = 'X'", [])).toThrow("append-only");
    expect(() => database.run("DELETE FROM events", [])).toThrow("append-only");
  });
});

describe("0008_agentNames", () => {
  test("keeps every agent row and frees a released agent's name", () => {
    const database = makeSqliteMemory();
    const service = new MigrateService(makeAppContext());
    service.migrate(database, MIGRATIONS.slice(0, 7));
    database.run(
      "INSERT INTO orchestrators (id, name, created_at, updated_at) VALUES ('o1', 'billing', 0, 0)",
      [],
    );
    const insert = `INSERT INTO agents (id, orch_id, name, terminal_id, origin, state, state_since, created_at, closed_at, stop_blocked, held_by)
      VALUES (?, 'o1', ?, ?, 'adopted', ?, 1, 2, ?, 1, 'Bash')`;
    database.run(insert, ["a1", "lane", "t1", "released", 5]);
    database.run(insert, ["a2", "api", "t2", "working", null]);

    const result = service.migrate(database, MIGRATIONS);

    expect(result).toEqual({ ok: true, value: { from: 7, to: MIGRATIONS.length } });
    database.run(insert, ["a3", "lane", "t3", "working", null]);
    expect(() => database.run(insert, ["a4", "lane", "t4", "working", null])).toThrow();
    expect(
      database.query<{ id: string; stop_blocked: number; held_by: string }>(
        "SELECT id, stop_blocked, held_by FROM agents ORDER BY id",
        [],
      ),
    ).toEqual([
      { id: "a1", stop_blocked: 1, held_by: "Bash" },
      { id: "a2", stop_blocked: 1, held_by: "Bash" },
      { id: "a3", stop_blocked: 1, held_by: "Bash" },
    ]);
  });
});

describe("0009_personPrompt", () => {
  test("ends every person window, which came from prompts that were not told apart", () => {
    const database = makeSqliteMemory();
    const service = new MigrateService(makeAppContext());
    service.migrate(database, MIGRATIONS.slice(0, 8));
    database.run(
      "INSERT INTO orchestrators (id, name, created_at, updated_at) VALUES ('o1', 'billing', 0, 0)",
      [],
    );
    database.run(
      `INSERT INTO agents (id, orch_id, name, terminal_id, origin, state, state_since, created_at, person_active_until)
       VALUES ('a1', 'o1', 'lane', 't1', 'adopted', 'working', 1, 2, 9999999999999)`,
      [],
    );

    service.migrate(database, MIGRATIONS);

    expect(
      database.query<{
        person_active_until: number | null;
        person_prompt_at: number | null;
      }>("SELECT person_active_until, person_prompt_at FROM agents", []),
    ).toEqual([{ person_active_until: null, person_prompt_at: null }]);
  });
});

function seedQueueEvent(
  database: ReturnType<typeof makeSqliteMemory>,
  id: string,
  columns: { answer: unknown; resolution: unknown; asks: unknown },
): void {
  database.run(
    `INSERT INTO queue_events (id, kind, priority, title, line, blocks, orch_id, created_by, state, version,
       answer, resolution, asks, touched_at, created_at, updated_at)
     VALUES (?, 'question', 2, 't', 'l', '[]', 'o1', 'agent', 'resolved', 1, ?, ?, ?, 1, 1, 1)`,
    [
      id,
      columns.answer === null ? null : JSON.stringify(columns.answer),
      columns.resolution === null ? null : JSON.stringify(columns.resolution),
      JSON.stringify(columns.asks),
    ],
  );
}

describe("0014_personId", () => {
  const LEGACY = "pavlo";

  test("rewrites the legacy id in answers, resolutions and Ask threads, and nothing else", () => {
    const database = makeSqliteMemory();
    const service = new MigrateService(makeAppContext());
    service.migrate(database, MIGRATIONS.slice(0, 13));
    database.run(
      "INSERT INTO orchestrators (id, name, created_at, updated_at) VALUES ('o1', 'billing', 0, 0)",
      [],
    );
    database.run(
      "INSERT INTO events (at, type, entity, source, payload) VALUES (1, 'EventHandedBack', 'event:ev1', 't', ?)",
      [JSON.stringify({ eventId: "ev1", by: LEGACY })],
    );
    const answer = { action: "answer", option: "A", text: LEGACY, by: LEGACY, at: 2 };
    seedQueueEvent(database, "ev1", {
      answer,
      resolution: { by: LEGACY, reason: LEGACY, at: 3 },
      asks: [
        { id: "m1", from: LEGACY, to: "agent", text: "one", at: 4, deliveredAt: null },
        { id: "m2", from: "agent", to: LEGACY, text: "two", at: 5, deliveredAt: 6 },
        {
          id: "m3",
          from: "orchestrator",
          to: "agent",
          text: "three",
          at: 7,
          deliveredAt: 8,
        },
      ],
    });
    seedQueueEvent(database, "ev2", {
      answer: { ...answer, by: "orchestrator" },
      resolution: null,
      asks: [],
    });

    expect(service.migrate(database, MIGRATIONS)).toEqual({
      ok: true,
      value: { from: 13, to: MIGRATIONS.length },
    });

    const rows = database
      .query<{ answer: string | null; resolution: string | null; asks: string }>(
        "SELECT answer, resolution, asks FROM queue_events ORDER BY id",
        [],
      )
      .map((row) => ({
        answer: row.answer === null ? null : JSON.parse(row.answer),
        resolution: row.resolution === null ? null : JSON.parse(row.resolution),
        asks: JSON.parse(row.asks),
      }));
    expect(rows).toEqual([
      {
        answer: { ...answer, by: "person" },
        resolution: { by: "person", reason: LEGACY, at: 3 },
        asks: [
          {
            id: "m1",
            from: "person",
            to: "agent",
            text: "one",
            at: 4,
            deliveredAt: null,
          },
          { id: "m2", from: "agent", to: "person", text: "two", at: 5, deliveredAt: 6 },
          {
            id: "m3",
            from: "orchestrator",
            to: "agent",
            text: "three",
            at: 7,
            deliveredAt: 8,
          },
        ],
      },
      { answer: { ...answer, by: "orchestrator" }, resolution: null, asks: [] },
    ]);
    expect(database.query<{ payload: string }>("SELECT payload FROM events", [])).toEqual(
      [{ payload: JSON.stringify({ eventId: "ev1", by: LEGACY }) }],
    );
  });
});
