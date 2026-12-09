import { Repository } from "@/core/base/repository.base.ts";
import { JsonValueSchema } from "@/core/schemas/json.schema.ts";
import type { JsonValue } from "@/core/types/json.typedefs.ts";
import type { SqlParameter } from "@/gateways/sqlite/sqlite.typedefs.ts";
import { involves, type Lock } from "@/modules/journal/entities/resourceLock.entity.ts";
import {
  LockHolderColumnSchema,
  LockQueueColumnSchema,
} from "@/modules/journal/schemas/domainEvent.schema.ts";

type LockRow = {
  readonly orch_id: string;
  readonly name: string;
  readonly holder: string | null;
  readonly queue: string;
  readonly version: number;
  readonly updated_at: number;
};

const COLUMNS = "orch_id, name, holder, queue, version, updated_at";

const UPSERT = `INSERT INTO locks (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?)
ON CONFLICT(orch_id, name) DO UPDATE SET holder = excluded.holder, queue = excluded.queue,
  version = excluded.version, updated_at = excluded.updated_at`;

function jsonColumn(text: string | null): JsonValue {
  if (text === null) return null;
  try {
    return JsonValueSchema.parse(JSON.parse(text));
  } catch {
    return null;
  }
}

function toLock(row: LockRow): Lock {
  return {
    orchestratorId: row.orch_id,
    name: row.name,
    holder: LockHolderColumnSchema.parse(jsonColumn(row.holder)),
    queue: LockQueueColumnSchema.parse(jsonColumn(row.queue)),
    version: row.version,
    updatedAt: row.updated_at,
  };
}

/** The `locks` projection: one row per (orchestrator, name), kept once it exists. */
export class ResourceLockRepository extends Repository {
  byName(orchestratorId: string, name: string): Lock | null {
    return (
      this.many(`SELECT ${COLUMNS} FROM locks WHERE orch_id = ? AND name = ?`, [
        orchestratorId,
        name,
      ])[0] ?? null
    );
  }

  /** Locks that someone holds or waits for, for the board and the status: one
   * orchestrator's, or everyone's. */
  busy(orchestratorId: string | null): readonly Lock[] {
    return this.many(
      `SELECT ${COLUMNS} FROM locks WHERE (holder IS NOT NULL OR queue != '[]')
       AND (? IS NULL OR orch_id = ?) ORDER BY orch_id, name`,
      [orchestratorId, orchestratorId],
    );
  }

  /** The locks one agent holds or waits for. */
  involving(agentId: string): readonly Lock[] {
    return this.busy(null).filter((lock) => involves(lock, agentId));
  }

  save(lock: Lock): void {
    this.database.run(UPSERT, [
      lock.orchestratorId,
      lock.name,
      lock.holder === null ? null : JSON.stringify(lock.holder),
      JSON.stringify(lock.queue),
      lock.version,
      lock.updatedAt,
    ]);
  }

  private many(sql: string, params: readonly SqlParameter[]): readonly Lock[] {
    return this.database.query<LockRow>(sql, params).map(toLock);
  }
}
