import { Repository } from "@/core/base/repository.base.ts";
import { JsonValueSchema } from "@/core/schemas/json.schema.ts";
import type { JsonValue } from "@/core/types/json.typedefs.ts";
import type { SqlParameter } from "@/gateways/sqlite/sqlite.typedefs.ts";
import { UNVERSIONED_ENTITY_KINDS } from "@/modules/journal/constants/journal.constants.ts";
import type {
  ManagedOrchestrator,
  Orchestrator,
} from "@/modules/journal/entities/orchestrator.entity.ts";
import type {
  RestState,
  TerminalRest,
} from "@/modules/journal/entities/terminalRest.entity.ts";
import type { Wake } from "@/modules/journal/entities/wake.entity.ts";
import type { WakeChain } from "@/modules/journal/entities/wakeChain.entity.ts";
import {
  ArgvColumnSchema,
  LaunchColumnSchema,
  ScopeColumnSchema,
} from "@/modules/journal/schemas/domainEvent.schema.ts";
import { parseEntityKey } from "@/modules/journal/utils/entityKey.utils.ts";

type OrchestratorRow = {
  readonly id: string;
  readonly name: string;
  readonly terminal_id: string | null;
  readonly version: number;
  readonly created_at: number;
  readonly updated_at: number;
  readonly home: string | null;
  readonly workspace: string | null;
  readonly scope: string;
  readonly session_id: string | null;
  readonly launch: string | null;
  readonly space_id: string | null;
  readonly argv: string | null;
  readonly archived_at: number | null;
  readonly closed_at: number | null;
  readonly start_error: string | null;
  readonly start_failures: number;
  readonly start_failed_at: number | null;
};

type WakeRow = {
  readonly id: string;
  readonly orch_id: string;
  readonly reason: string;
  readonly entity: string;
  readonly entity_version: number;
  readonly body: string;
  readonly created_at: number;
  readonly delivered_at: number | null;
  readonly acked_at: number | null;
  readonly sends: number;
  readonly version: number;
};

type ChainRow = {
  readonly orch_id: string;
  readonly started_at: number | null;
  readonly step: number;
  readonly pings: number;
  readonly version: number;
};

type TerminalRow = {
  readonly terminal_id: string;
  readonly state: RestState;
  readonly changed_at: number;
  readonly version: number;
};

const ORCHESTRATOR_COLUMNS = `id, name, terminal_id, version, created_at, updated_at, home,
  workspace, scope, session_id, launch, space_id, argv, archived_at, closed_at,
  start_error, start_failures, start_failed_at`;
const WAKE_COLUMNS =
  "id, orch_id, reason, entity, entity_version, body, created_at, delivered_at, acked_at, sends, version";

const VERSION_SQL = new Map([
  ["orch", "SELECT version FROM orchestrators WHERE id = ?"],
  ["wake", "SELECT version FROM wakes WHERE id = ?"],
  ["chain", "SELECT version FROM wake_chains WHERE orch_id = ?"],
  ["terminal", "SELECT version FROM terminal_rest WHERE terminal_id = ?"],
  ["agent", "SELECT version FROM agents WHERE id = ?"],
  ["event", "SELECT version FROM queue_events WHERE id = ?"],
  ["lock", "SELECT version FROM locks WHERE orch_id || '/' || name = ?"],
]);

function jsonColumn(text: string | null): JsonValue {
  if (text === null) return null;
  try {
    return JsonValueSchema.parse(JSON.parse(text));
  } catch {
    return null;
  }
}

/** The managed part, or null for an orchestrator registered by hand (or a row whose
 * launch no longer reads, which orch then cannot restart). */
function toManaged(row: OrchestratorRow): ManagedOrchestrator | null {
  const launch = LaunchColumnSchema.parse(jsonColumn(row.launch));
  if (launch === null || row.home === null || row.workspace === null) return null;
  if (row.session_id === null) return null;
  return {
    home: row.home,
    workspace: row.workspace,
    scope: ScopeColumnSchema.parse(jsonColumn(row.scope)),
    sessionId: row.session_id,
    launch,
    spaceId: row.space_id,
    argv: ArgvColumnSchema.parse(jsonColumn(row.argv)),
  };
}

function toOrchestrator(row: OrchestratorRow): Orchestrator {
  return {
    id: row.id,
    name: row.name,
    terminalId: row.terminal_id,
    managed: toManaged(row),
    archivedAt: row.archived_at,
    closedAt: row.closed_at,
    startFailure:
      row.start_failures > 0 && row.start_error !== null
        ? {
            error: row.start_error,
            failures: row.start_failures,
            at: row.start_failed_at ?? 0,
          }
        : null,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toWake(row: WakeRow): Wake {
  return {
    id: row.id,
    orchestratorId: row.orch_id,
    reason: row.reason,
    entity: row.entity,
    entityVersion: row.entity_version,
    body: row.body,
    createdAt: row.created_at,
    deliveredAt: row.delivered_at,
    ackedAt: row.acked_at,
    sends: row.sends,
    version: row.version,
  };
}

function placeholders(count: number): string {
  return Array.from({ length: count }, () => "?").join(", ");
}

/** Reads of the projection tables, for the journal itself and for the modules above
 * it. Writes happen only through the append service. */
export class ProjectionsRepository extends Repository {
  orchestratorById(id: string): Orchestrator | null {
    return this.oneOrchestrator(
      `SELECT ${ORCHESTRATOR_COLUMNS} FROM orchestrators WHERE id = ?`,
      [id],
    );
  }

  orchestratorByName(name: string): Orchestrator | null {
    return this.oneOrchestrator(
      `SELECT ${ORCHESTRATOR_COLUMNS} FROM orchestrators WHERE name = ?`,
      [name],
    );
  }

  orchestratorByTerminal(terminalId: string): Orchestrator | null {
    return this.oneOrchestrator(
      `SELECT ${ORCHESTRATOR_COLUMNS} FROM orchestrators WHERE terminal_id = ? ORDER BY updated_at DESC LIMIT 1`,
      [terminalId],
    );
  }

  orchestrators(): readonly Orchestrator[] {
    return this.database
      .query<OrchestratorRow>(
        `SELECT ${ORCHESTRATOR_COLUMNS} FROM orchestrators ORDER BY created_at, id`,
        [],
      )
      .map(toOrchestrator);
  }

  /** Open wakes of one orchestrator, oldest first. */
  openWakes(orchestratorId: string): readonly Wake[] {
    return this.database
      .query<WakeRow>(
        `SELECT ${WAKE_COLUMNS} FROM wakes WHERE orch_id = ? AND acked_at IS NULL ORDER BY created_at, id`,
        [orchestratorId],
      )
      .map(toWake);
  }

  wakesByIds(ids: readonly string[]): readonly Wake[] {
    if (ids.length === 0) return [];
    return this.database
      .query<WakeRow>(
        `SELECT ${WAKE_COLUMNS} FROM wakes WHERE id IN (${placeholders(ids.length)})`,
        ids,
      )
      .map(toWake);
  }

  wakeByEntity(entity: string, entityVersion: number): Wake | null {
    const row = this.database.query<WakeRow>(
      `SELECT ${WAKE_COLUMNS} FROM wakes WHERE entity = ? AND entity_version = ?`,
      [entity, entityVersion],
    )[0];
    return row === undefined ? null : toWake(row);
  }

  countOpenWakes(): number {
    return (
      this.database.query<{ n: number }>(
        "SELECT count(*) AS n FROM wakes WHERE acked_at IS NULL",
        [],
      )[0]?.n ?? 0
    );
  }

  chain(orchestratorId: string): WakeChain | null {
    const row = this.database.query<ChainRow>(
      "SELECT orch_id, started_at, step, pings, version FROM wake_chains WHERE orch_id = ?",
      [orchestratorId],
    )[0];
    if (row === undefined) return null;
    return {
      orchestratorId: row.orch_id,
      startedAt: row.started_at,
      step: row.step,
      pings: row.pings,
      version: row.version,
    };
  }

  terminalRest(terminalId: string): TerminalRest | null {
    const row = this.database.query<TerminalRow>(
      "SELECT terminal_id, state, changed_at, version FROM terminal_rest WHERE terminal_id = ?",
      [terminalId],
    )[0];
    if (row === undefined) return null;
    return {
      terminalId: row.terminal_id,
      state: row.state,
      changedAt: row.changed_at,
      version: row.version,
    };
  }

  /** Whether `key` is still at `version`, which is what decides if a timer fires. An
   * unversioned kind always is; a missing chain is at version 0; any other missing
   * entity, or an unknown kind, is not. */
  isCurrent(key: string, version: number): boolean {
    const ref = parseEntityKey(key);
    if (ref === null) return false;
    if (UNVERSIONED_ENTITY_KINDS.includes(ref.kind)) return true;
    const sql = VERSION_SQL.get(ref.kind);
    if (sql === undefined) return false;
    const current = this.database.query<{ version: number }>(sql, [ref.id])[0]?.version;
    return (current ?? (ref.kind === "chain" ? 0 : null)) === version;
  }

  private oneOrchestrator(
    sql: string,
    params: readonly SqlParameter[],
  ): Orchestrator | null {
    const row = this.database.query<OrchestratorRow>(sql, params)[0];
    return row === undefined ? null : toOrchestrator(row);
  }
}
