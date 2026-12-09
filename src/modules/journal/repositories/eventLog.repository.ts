import { Repository } from "@/core/base/repository.base.ts";
import {
  type AgentSignal,
  type DomainEvent,
  DomainEventSchema,
} from "@/modules/journal/schemas/domainEvent.schema.ts";
import type { StoredEvent } from "@/modules/journal/types/journal.typedefs.ts";
import { entityOfEvent } from "@/modules/journal/utils/domainState.utils.ts";
import { entityKey } from "@/modules/journal/utils/entityKey.utils.ts";

type EventRow = {
  readonly seq: number;
  readonly at: number;
  readonly type: string;
  readonly source: string;
  readonly payload: string;
};

const INSERT =
  "INSERT INTO events (at, type, entity, source, payload) VALUES (?, ?, ?, ?, ?) RETURNING seq";
const SELECT_ALL = "SELECT seq, at, type, source, payload FROM events ORDER BY seq";
const COUNT_BY_TYPE = "SELECT count(*) AS n FROM events WHERE type = ?";
const LATEST_SEQ = "SELECT max(seq) AS n FROM events";
const AGENT_SIGNALS =
  "SELECT payload FROM events WHERE entity = ? AND type = 'AgentObserved' ORDER BY seq DESC LIMIT ?";
const LATEST_AT_OF_ENTITY =
  "SELECT at FROM events WHERE entity = ? AND type = ? ORDER BY seq DESC LIMIT 1";
const NEWEST_ENTITY_OF_TYPE =
  "SELECT entity FROM events WHERE type = ? ORDER BY seq DESC LIMIT 1";

/** The append-only `events` table. The payload is the event without its `type`, which
 * has a column of its own. */
export class EventLogRepository extends Repository {
  insert(at: number, event: DomainEvent, source: string): number {
    const { type, ...payload } = event;
    const rows = this.database.query<{ seq: number }>(INSERT, [
      at,
      type,
      entityOfEvent(event),
      source,
      JSON.stringify(payload),
    ]);
    const seq = rows[0]?.seq;
    if (seq === undefined) throw new Error("events insert returned no seq");
    return seq;
  }

  /** Every event in order. A row that no longer parses is an error, not a skip: a
   * rebuild that silently drops history would be a wrong projection. */
  all(): readonly StoredEvent[] {
    return this.database.query<EventRow>(SELECT_ALL, []).map((row) => {
      const parsed = DomainEventSchema.safeParse({
        ...JSON.parse(row.payload),
        type: row.type,
      });
      if (!parsed.success)
        throw new Error(`event ${row.seq} (${row.type}) does not parse`);
      return { seq: row.seq, at: row.at, source: row.source, event: parsed.data };
    });
  }

  /** The sequence number of the newest event; 0 for an empty log. A reader that saw
   * this number has seen every change up to it. */
  latestSeq(): number {
    return this.database.query<{ n: number | null }>(LATEST_SEQ, [])[0]?.n ?? 0;
  }

  /** The entity key of the newest event of a type, or null when there is none. */
  newestEntityOfType(type: DomainEvent["type"]): string | null {
    return (
      this.database.query<{ entity: string }>(NEWEST_ENTITY_OF_TYPE, [type])[0]?.entity ??
      null
    );
  }

  /** When the newest event of a type was logged for an entity, or null when none was. */
  latestAtOf(entity: string, type: DomainEvent["type"]): number | null {
    return (
      this.database.query<{ at: number }>(LATEST_AT_OF_ENTITY, [entity, type])[0]?.at ??
      null
    );
  }

  /** The signals hooks gave an agent, newest first; a payload that does not parse is
   * skipped, since this only reads what the agent did last. */
  agentSignals(agentId: string, limit: number): readonly AgentSignal[] {
    return this.database
      .query<{ payload: string }>(AGENT_SIGNALS, [entityKey("agent", agentId), limit])
      .flatMap((row) => {
        const parsed = DomainEventSchema.safeParse({
          ...JSON.parse(row.payload),
          type: "AgentObserved",
        });
        return parsed.success && parsed.data.type === "AgentObserved"
          ? [parsed.data.signal]
          : [];
      });
  }

  countOfType(type: DomainEvent["type"]): number {
    return this.database.query<{ n: number }>(COUNT_BY_TYPE, [type])[0]?.n ?? 0;
  }
}
