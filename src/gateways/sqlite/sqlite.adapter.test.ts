import { afterEach, describe, expect, test } from "bun:test";
import { join } from "node:path";

import { createTempDir, type TempDir } from "@/testing/utils/tempDir.utils.ts";

import { SqliteAdapter } from "./sqlite.adapter.ts";

let tempDir: TempDir | null = null;

afterEach(() => {
  tempDir?.remove();
  tempDir = null;
});

function fileDatabase(): SqliteAdapter {
  tempDir = createTempDir("orch-sqlite");
  return new SqliteAdapter(join(tempDir.path, "t.db"));
}

describe("SqliteAdapter pragmas", () => {
  test("a file database runs in WAL mode", () => {
    const database = fileDatabase();
    const [row] = database.query<{ journal_mode: string }>("PRAGMA journal_mode", []);
    expect(row?.journal_mode).toBe("wal");
    database.close();
  });

  test("foreign keys are enforced", () => {
    const database = new SqliteAdapter(":memory:");
    database.exec("CREATE TABLE parent (id INTEGER PRIMARY KEY)");
    database.exec("CREATE TABLE child (parent_id INTEGER REFERENCES parent(id))");

    expect(() => database.run("INSERT INTO child VALUES (?)", [99])).toThrow(
      "FOREIGN KEY",
    );
    database.close();
  });
});

describe("SqliteAdapter queries", () => {
  test("run binds parameters and query reads typed rows back", () => {
    const database = new SqliteAdapter(":memory:");
    database.exec("CREATE TABLE t (a TEXT, b INTEGER)");
    database.run("INSERT INTO t VALUES (?, ?)", ["x", 3]);

    expect(
      database.query<{ a: string; b: number }>("SELECT a, b FROM t WHERE b = ?", [3]),
    ).toEqual([{ a: "x", b: 3 }]);
    database.close();
  });

  test("user_version round-trips", () => {
    const database = new SqliteAdapter(":memory:");
    expect(database.getUserVersion()).toBe(0);
    database.setUserVersion(7);
    expect(database.getUserVersion()).toBe(7);
    database.close();
  });
});

function tableDatabase(): SqliteAdapter {
  const database = new SqliteAdapter(":memory:");
  database.exec("CREATE TABLE t (n INTEGER)");
  return database;
}

describe("SqliteAdapter.transaction", () => {
  test("commits when the callback returns and passes its value through", () => {
    const database = tableDatabase();
    const returned = database.transaction(() => {
      database.run("INSERT INTO t VALUES (1)", []);
      return "done";
    });

    expect(returned).toBe("done");
    expect(database.query("SELECT n FROM t", [])).toHaveLength(1);
  });

  test("rolls everything back when the callback throws", () => {
    const database = tableDatabase();

    expect(() =>
      database.transaction(() => {
        database.run("INSERT INTO t VALUES (1)", []);
        throw new Error("abort");
      }),
    ).toThrow("abort");

    expect(database.query("SELECT n FROM t", [])).toHaveLength(0);
  });

  test("a version bump inside a failed transaction is rolled back too", () => {
    const database = tableDatabase();

    expect(() =>
      database.transaction(() => {
        database.setUserVersion(5);
        throw new Error("abort");
      }),
    ).toThrow();

    expect(database.getUserVersion()).toBe(0);
  });
});
