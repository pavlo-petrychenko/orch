import { Database, type Statement } from "bun:sqlite";

import type { Sqlite, SqlParameter } from "./sqlite.typedefs.ts";

const BUSY_TIMEOUT_MS = 5000;

/** One `bun:sqlite` handle with WAL and foreign keys on, and a prepared-statement
 * cache keyed by the SQL text: safe and bounded because every SQL string this project
 * runs is a literal constant. */
export class SqliteAdapter implements Sqlite {
  private readonly database: Database;
  private readonly statementCache = new Map<string, Statement>();

  constructor(path: string) {
    this.database = new Database(path);
    this.database.exec("PRAGMA journal_mode = WAL");
    this.database.exec("PRAGMA foreign_keys = ON");
    this.database.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`);
  }

  private prepared(sql: string): Statement {
    const cached = this.statementCache.get(sql);
    if (cached !== undefined) return cached;
    const statement = this.database.prepare(sql);
    this.statementCache.set(sql, statement);
    return statement;
  }

  exec(sql: string): void {
    this.database.exec(sql);
  }

  query<RowType>(sql: string, params: readonly SqlParameter[]): readonly RowType[] {
    // SAFETY: `bun:sqlite` cannot type a row from the SQL text; the caller names
    // `RowType` to match the columns their own SQL selects.
    return this.prepared(sql).all(...params) as RowType[];
  }

  run(sql: string, params: readonly SqlParameter[]): void {
    this.prepared(sql).run(...params);
  }

  transaction<T>(work: () => T): T {
    return this.database.transaction(work)();
  }

  getUserVersion(): number {
    // SAFETY: `PRAGMA user_version` always returns exactly one row shaped
    // `{ user_version: <integer> }`.
    const row = this.database.query("PRAGMA user_version").get() as {
      user_version: number;
    } | null;
    return row?.user_version ?? 0;
  }

  setUserVersion(version: number): void {
    // PRAGMA does not accept a bound parameter; the integer is trusted, interpolated.
    this.database.exec(`PRAGMA user_version = ${Math.trunc(version)}`);
  }

  close(): void {
    this.database.close();
  }
}
