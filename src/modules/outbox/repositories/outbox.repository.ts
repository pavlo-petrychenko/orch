import { Repository } from "@/core/base/repository.base.ts";
import { JsonValueSchema } from "@/core/schemas/json.schema.ts";
import type { OutboxRow } from "@/modules/outbox/types/outbox.typedefs.ts";

type Row = {
  readonly id: string;
  readonly channel: string;
  readonly target: string;
  readonly payload: string;
  readonly attempts: number;
  readonly next_at: number;
};

const OPEN = "sent_at IS NULL AND failed_at IS NULL AND dropped_at IS NULL";
const SELECT_DUE = `SELECT id, channel, target, payload, attempts, next_at FROM outbox
WHERE ${OPEN} AND next_at <= ? ORDER BY next_at, id`;
const SELECT_PENDING = `SELECT id, channel, target, payload, attempts, next_at FROM outbox
WHERE ${OPEN} AND channel = ? AND target = ? ORDER BY next_at, id`;
const SELECT_NEXT = `SELECT min(next_at) AS due FROM outbox WHERE ${OPEN}`;
const MARK_SENT = "UPDATE outbox SET sent_at = ? WHERE id = ?";
const DEFER = "UPDATE outbox SET next_at = ? WHERE id = ?";
const RETRY = "UPDATE outbox SET attempts = ?, next_at = ?, last_error = ? WHERE id = ?";
const FAIL = "UPDATE outbox SET attempts = ?, failed_at = ?, last_error = ? WHERE id = ?";
const DROP = "UPDATE outbox SET dropped_at = ?, last_error = ? WHERE id = ?";

function toRow(row: Row): OutboxRow {
  return {
    id: row.id,
    channel: row.channel,
    target: row.target,
    payload: JsonValueSchema.parse(JSON.parse(row.payload)),
    attempts: row.attempts,
    nextAt: row.next_at,
  };
}

/** The `outbox` table, after the journal has written a row: what is due, and each
 * way a delivery attempt can end. */
export class OutboxRepository extends Repository {
  due(now: number): readonly OutboxRow[] {
    return this.database.query<Row>(SELECT_DUE, [now]).map(toRow);
  }

  /** Every open row of one channel and target, due or not: for a handler that can
   * take them early (a Stop hook handing over what was not typed). */
  pending(channel: string, target: string): readonly OutboxRow[] {
    return this.database.query<Row>(SELECT_PENDING, [channel, target]).map(toRow);
  }

  nextDueAt(): number | null {
    return this.database.query<{ due: number | null }>(SELECT_NEXT, [])[0]?.due ?? null;
  }

  markSent(id: string, at: number): void {
    this.database.run(MARK_SENT, [at, id]);
  }

  defer(id: string, until: number): void {
    this.database.run(DEFER, [until, id]);
  }

  retry(id: string, attempts: number, nextAt: number, error: string): void {
    this.database.run(RETRY, [attempts, nextAt, error, id]);
  }

  fail(id: string, attempts: number, at: number, error: string): void {
    this.database.run(FAIL, [attempts, at, error, id]);
  }

  drop(id: string, at: number, reason: string): void {
    this.database.run(DROP, [at, reason, id]);
  }
}
