import { Repository } from "@/core/base/repository.base.ts";
import type { TimerRow } from "@/modules/timers/types/timers.typedefs.ts";

type Row = {
  readonly id: string;
  readonly due_at: number;
  readonly kind: string;
  readonly entity: string;
  readonly entity_version: number;
  readonly payload: string;
};

const SELECT_DUE = `SELECT id, due_at, kind, entity, entity_version, payload FROM timers
WHERE fired_at IS NULL AND due_at <= ? ORDER BY due_at, id`;
const SELECT_NEXT = "SELECT min(due_at) AS due FROM timers WHERE fired_at IS NULL";
const SELECT_FIRED = "SELECT fired_at FROM timers WHERE id = ?";
const SELECT_WAKE_ME_OF = `SELECT id FROM timers WHERE fired_at IS NULL AND kind = 'wake_me'
AND json_extract(payload, '$.orchestratorId') = ?`;
const MARK_FIRED = "UPDATE timers SET fired_at = ? WHERE id = ? AND fired_at IS NULL";

/** The `timers` table, after the journal has written a row: what is due, and marking
 * a row fired, which is its idempotency key. */
export class TimersRepository extends Repository {
  due(now: number): readonly TimerRow[] {
    return this.database.query<Row>(SELECT_DUE, [now]).map((row) => ({
      id: row.id,
      dueAt: row.due_at,
      kind: row.kind,
      entity: row.entity,
      entityVersion: row.entity_version,
      payload: row.payload,
    }));
  }

  nextDueAt(): number | null {
    return this.database.query<{ due: number | null }>(SELECT_NEXT, [])[0]?.due ?? null;
  }

  isFired(id: string): boolean {
    const row = this.database.query<{ fired_at: number | null }>(SELECT_FIRED, [id])[0];
    return row !== undefined && row.fired_at !== null;
  }

  markFired(id: string, at: number): void {
    this.database.run(MARK_FIRED, [at, id]);
  }

  /** Marks every pending `wake_me` timer of the orchestrator fired, so none raises a
   * wake for it later; says how many. */
  cancelWakeMe(orchestratorId: string, at: number): number {
    const pending = this.database.query<{ id: string }>(SELECT_WAKE_ME_OF, [
      orchestratorId,
    ]);
    for (const timer of pending) this.markFired(timer.id, at);
    return pending.length;
  }
}
