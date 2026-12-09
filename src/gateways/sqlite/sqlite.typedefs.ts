/** A bind value is one of a small closed set of SQLite storage classes. */
export type SqlParameter = string | number | boolean | null;

/** **Never faked**: transactions, WAL and foreign keys are the behavior under test, so
 * tests use a real in-memory database. `exec` runs unparameterized DDL, `query`
 * returns rows, `run` executes one parameterized statement. `transaction` commits when
 * the callback returns and rolls back when it throws. */
export type Sqlite = {
  readonly exec: (sql: string) => void;
  readonly query: <RowType>(
    sql: string,
    params: readonly SqlParameter[],
  ) => readonly RowType[];
  readonly run: (sql: string, params: readonly SqlParameter[]) => void;
  readonly transaction: <T>(work: () => T) => T;
  readonly getUserVersion: () => number;
  readonly setUserVersion: (version: number) => void;
  readonly close: () => void;
};
