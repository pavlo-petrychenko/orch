import { Repository } from "@/core/base/repository.base.ts";
import type { Sqlite } from "@/gateways/sqlite/sqlite.typedefs.ts";

const UPSERT =
  "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value";
const SELECT_ONE = "SELECT value FROM meta WHERE key = ?";

/** Daemon facts that outlive the process, in the `meta` table. */
export class DaemonMetaRepository extends Repository {
  set(database: Sqlite, key: string, value: string): void {
    database.run(UPSERT, [key, value]);
  }

  get(database: Sqlite, key: string): string | null {
    const rows = database.query<{ value: string }>(SELECT_ONE, [key]);
    return rows[0]?.value ?? null;
  }
}
