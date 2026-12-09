import { Repository } from "@/core/base/repository.base.ts";
import type { SqlParameter } from "@/gateways/sqlite/sqlite.typedefs.ts";
import type { Grant } from "@/modules/journal/entities/grant.entity.ts";

type GrantRow = {
  readonly id: string;
  readonly orch_id: string;
  readonly agent_id: string;
  readonly agent_name: string;
  readonly what: string;
  readonly scope: string | null;
  readonly until_at: number | null;
  readonly created_at: number;
};

const COLUMNS = "id, orch_id, agent_id, agent_name, what, scope, until_at, created_at";

const INSERT = `INSERT INTO grants (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(id) DO NOTHING`;

function toGrant(row: GrantRow): Grant {
  return {
    id: row.id,
    orchestratorId: row.orch_id,
    agentId: row.agent_id,
    agentName: row.agent_name,
    what: row.what,
    scope: row.scope,
    until: row.until_at,
    createdAt: row.created_at,
  };
}

/** The `grants` projection. A grant is never changed, only added; one that has lapsed
 * is left out of the lists, not deleted. */
export class GrantRepository extends Repository {
  /** Grants in force at `now`, oldest first: one agent's, or every agent's of one
   * orchestrator, or everyone's. */
  active(
    now: number,
    filter: { readonly orchestratorId?: string; readonly agentId?: string },
  ): readonly Grant[] {
    return this.many(
      `SELECT ${COLUMNS} FROM grants
       WHERE (until_at IS NULL OR until_at > ?) AND (? IS NULL OR orch_id = ?) AND (? IS NULL OR agent_id = ?)
       ORDER BY created_at, id`,
      [
        now,
        filter.orchestratorId ?? null,
        filter.orchestratorId ?? null,
        filter.agentId ?? null,
        filter.agentId ?? null,
      ],
    );
  }

  save(grant: Grant): void {
    this.database.run(INSERT, [
      grant.id,
      grant.orchestratorId,
      grant.agentId,
      grant.agentName,
      grant.what,
      grant.scope,
      grant.until,
      grant.createdAt,
    ]);
  }

  private many(sql: string, params: readonly SqlParameter[]): readonly Grant[] {
    return this.database.query<GrantRow>(sql, params).map(toGrant);
  }
}
