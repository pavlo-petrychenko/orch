import { SqliteAdapter } from "@/gateways/sqlite/sqlite.adapter.ts";
import type { Sqlite } from "@/gateways/sqlite/sqlite.typedefs.ts";

/** Not a fake in the usual sense: a real `bun:sqlite` database held in memory, because
 * transactions, WAL semantics and foreign keys are the behavior under test. */
export function makeSqliteMemory(): Sqlite {
  return new SqliteAdapter(":memory:");
}

/** A real database in a file, for a test that closes it and opens it again, as a
 * restarted daemon does. */
export function makeSqliteFile(path: string): Sqlite {
  return new SqliteAdapter(path);
}
