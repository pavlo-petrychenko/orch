import { Repository } from "@/core/base/repository.base.ts";
import { JsonValueSchema } from "@/core/schemas/json.schema.ts";
import type { JsonValue } from "@/core/types/json.typedefs.ts";
import type { SqlParameter } from "@/gateways/sqlite/sqlite.typedefs.ts";
import type {
  Priority,
  QueueEvent,
} from "@/modules/journal/entities/queueEvent.entity.ts";
import {
  AnswerColumnSchema,
  AsksColumnSchema,
  BlocksColumnSchema,
  EventCreatorSchema,
  EventKindSchema,
  EventStateSchema,
  PermissionColumnSchema,
  PlanColumnSchema,
  ResolutionColumnSchema,
} from "@/modules/journal/schemas/domainEvent.schema.ts";

type EventRow = {
  readonly id: string;
  readonly kind: string;
  readonly priority: number;
  readonly title: string;
  readonly line: string;
  readonly blocks: string;
  readonly orch_id: string;
  readonly agent_id: string | null;
  readonly terminal_id: string | null;
  readonly created_by: string;
  readonly dedupe_key: string | null;
  readonly permission: string | null;
  readonly plan: string | null;
  readonly state: string;
  readonly version: number;
  readonly snoozed_until: number | null;
  readonly stale_at: number | null;
  readonly stale_remove_at: number | null;
  readonly answer: string | null;
  readonly resolution: string | null;
  readonly asks: string;
  readonly pings: number;
  readonly last_ping_at: number | null;
  readonly touched_at: number;
  readonly created_at: number;
  readonly updated_at: number;
};

const COLUMNS = `id, kind, priority, title, line, blocks, orch_id, agent_id, terminal_id, created_by,
  dedupe_key, permission, plan, state, version, snoozed_until, stale_at, stale_remove_at, answer, resolution,
  asks, pings, last_ping_at, touched_at, created_at, updated_at`;

const UPSERT = `INSERT INTO queue_events (${COLUMNS})
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET agent_id = excluded.agent_id, priority = excluded.priority, title = excluded.title,
  line = excluded.line, blocks = excluded.blocks, plan = excluded.plan, state = excluded.state,
  version = excluded.version, snoozed_until = excluded.snoozed_until,
  stale_at = excluded.stale_at, stale_remove_at = excluded.stale_remove_at,
  answer = excluded.answer, resolution = excluded.resolution, asks = excluded.asks,
  pings = excluded.pings, last_ping_at = excluded.last_ping_at,
  touched_at = excluded.touched_at, updated_at = excluded.updated_at`;

const LIVE_STATES = "state IN ('open', 'snoozed', 'stale', 'answered', 'handed_back')";

function jsonColumn(text: string | null): JsonValue {
  if (text === null) return null;
  try {
    return JsonValueSchema.parse(JSON.parse(text));
  } catch {
    return null;
  }
}

function priorityOf(value: number): Priority {
  return value === 1 || value === 2 ? value : 3;
}

function toEvent(row: EventRow): QueueEvent {
  return {
    id: row.id,
    kind: EventKindSchema.catch("general").parse(row.kind),
    priority: priorityOf(row.priority),
    title: row.title,
    line: row.line,
    blocks: BlocksColumnSchema.parse(jsonColumn(row.blocks)),
    orchestratorId: row.orch_id,
    agentId: row.agent_id,
    terminalId: row.terminal_id,
    createdBy: EventCreatorSchema.catch("agent").parse(row.created_by),
    dedupeKey: row.dedupe_key,
    permission: PermissionColumnSchema.parse(jsonColumn(row.permission)),
    plan: PlanColumnSchema.parse(jsonColumn(row.plan)),
    state: EventStateSchema.catch("expired").parse(row.state),
    version: row.version,
    snoozedUntil: row.snoozed_until,
    staleAt: row.stale_at,
    staleRemoveAt: row.stale_remove_at,
    answer: AnswerColumnSchema.parse(jsonColumn(row.answer)),
    resolution: ResolutionColumnSchema.parse(jsonColumn(row.resolution)),
    asks: AsksColumnSchema.parse(jsonColumn(row.asks)),
    pings: row.pings,
    lastPingAt: row.last_ping_at,
    touchedAt: row.touched_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** The `queue_events` projection: reads for every module, and the upsert the journal's
 * slice repository uses. */
export class QueueEventRepository extends Repository {
  byId(id: string): QueueEvent | null {
    return this.one(`SELECT ${COLUMNS} FROM queue_events WHERE id = ?`, [id]);
  }

  /** The live event a `dedupeKey` names, so raising the same thing twice is one event. */
  liveByDedupeKey(key: string): QueueEvent | null {
    return this.one(
      `SELECT ${COLUMNS} FROM queue_events WHERE dedupe_key = ? AND ${LIVE_STATES} ORDER BY created_at DESC LIMIT 1`,
      [key],
    );
  }

  /** The newest event raised under a dedupe key, finished or not: a plan sent back for
   * changes is a finished event its next version reopens. */
  latestByDedupeKey(key: string): QueueEvent | null {
    return this.one(
      `SELECT ${COLUMNS} FROM queue_events WHERE dedupe_key = ? ORDER BY created_at DESC, id DESC LIMIT 1`,
      [key],
    );
  }

  /** The person's queue: everything not finished, highest priority first, oldest first. */
  live(orchestratorId: string | null): readonly QueueEvent[] {
    return this.many(
      `SELECT ${COLUMNS} FROM queue_events WHERE ${LIVE_STATES}
       AND (? IS NULL OR orch_id = ?) ORDER BY priority, created_at, id`,
      [orchestratorId, orchestratorId],
    );
  }

  /** Every event of one agent that is still live. */
  liveOfAgent(agentId: string): readonly QueueEvent[] {
    return this.many(
      `SELECT ${COLUMNS} FROM queue_events WHERE agent_id = ? AND ${LIVE_STATES} ORDER BY created_at, id`,
      [agentId],
    );
  }

  /** Live events an orchestrator raised itself (no agent owns them). */
  liveOfOrchestratorTerminal(terminalId: string): readonly QueueEvent[] {
    return this.many(
      `SELECT ${COLUMNS} FROM queue_events WHERE agent_id IS NULL AND terminal_id = ? AND ${LIVE_STATES}
       ORDER BY created_at, id`,
      [terminalId],
    );
  }

  /** Open P3 events, for the daily digest. */
  openOfPriority(priority: Priority): readonly QueueEvent[] {
    return this.many(
      `SELECT ${COLUMNS} FROM queue_events WHERE state = 'open' AND priority = ? ORDER BY created_at, id`,
      [priority],
    );
  }

  /** Finished events since `sinceMs`, newest first: the Activity list. */
  finishedSince(sinceMs: number, limit: number): readonly QueueEvent[] {
    return this.many(
      `SELECT ${COLUMNS} FROM queue_events WHERE state IN ('resolved', 'expired') AND updated_at >= ?
       ORDER BY updated_at DESC, id LIMIT ?`,
      [sinceMs, limit],
    );
  }

  /** Events changed at or after `sinceMs`, for the UI files. */
  changedSince(sinceMs: number): readonly QueueEvent[] {
    return this.many(
      `SELECT ${COLUMNS} FROM queue_events WHERE updated_at >= ? ORDER BY updated_at, id`,
      [sinceMs],
    );
  }

  save(event: QueueEvent): void {
    this.database.run(UPSERT, [
      event.id,
      event.kind,
      priorityOf(event.priority),
      event.title,
      event.line,
      JSON.stringify(event.blocks),
      event.orchestratorId,
      event.agentId,
      event.terminalId,
      event.createdBy,
      event.dedupeKey,
      event.permission === null ? null : JSON.stringify(event.permission),
      event.plan === null ? null : JSON.stringify(event.plan),
      event.state,
      event.version,
      event.snoozedUntil,
      event.staleAt,
      event.staleRemoveAt,
      event.answer === null ? null : JSON.stringify(event.answer),
      event.resolution === null ? null : JSON.stringify(event.resolution),
      JSON.stringify(event.asks),
      event.pings,
      event.lastPingAt,
      event.touchedAt,
      event.createdAt,
      event.updatedAt,
    ]);
  }

  private one(sql: string, params: readonly SqlParameter[]): QueueEvent | null {
    const row = this.database.query<EventRow>(sql, params)[0];
    return row === undefined ? null : toEvent(row);
  }

  private many(sql: string, params: readonly SqlParameter[]): readonly QueueEvent[] {
    return this.database.query<EventRow>(sql, params).map(toEvent);
  }
}
