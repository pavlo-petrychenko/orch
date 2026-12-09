import { Service } from "@/core/base/service.base.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import type { Sqlite } from "@/gateways/sqlite/sqlite.typedefs.ts";
import type {
  Migration,
  MigrationOutcome,
} from "@/modules/daemon/types/migration.typedefs.ts";

/** Applies numbered migrations in order. Each runs in its own transaction together
 * with the `user_version` bump, so a failure leaves the database at the last good
 * version. A database newer than this binary is refused rather than guessed at. */
export class MigrateService extends Service {
  migrate(
    database: Sqlite,
    migrations: readonly Migration[],
  ): Result<MigrationOutcome, string> {
    const gap = migrations.findIndex(
      (migration, index) => migration.version !== index + 1,
    );
    if (gap !== -1) {
      return {
        ok: false,
        error: `migrations are not numbered 1..n: gap at index ${gap}`,
      };
    }
    const from = database.getUserVersion();
    const latest = migrations.length;
    if (from > latest) {
      return {
        ok: false,
        error: `database is at version ${from}, newer than this binary knows (${latest}); upgrade orch`,
      };
    }
    for (const migration of migrations.slice(from)) {
      try {
        database.transaction(() => {
          database.exec(migration.sql);
          database.setUserVersion(migration.version);
        });
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        return { ok: false, error: `migration ${migration.name} failed: ${reason}` };
      }
      this.gateways.logger.info(`applied migration ${migration.name}`);
    }
    return { ok: true, value: { from, to: latest } };
  }
}
