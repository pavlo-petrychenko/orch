export type Migration = {
  /** 1-based and gap-free: the value stored in `PRAGMA user_version`. */
  readonly version: number;
  readonly name: string;
  readonly sql: string;
};

export type MigrationOutcome = {
  readonly from: number;
  readonly to: number;
};
