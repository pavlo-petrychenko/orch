import { Repository } from "@/core/base/repository.base.ts";
import type { SqlParameter } from "@/gateways/sqlite/sqlite.typedefs.ts";
import {
  DELIVERY_VIAS,
  MESSAGE_KINDS,
  MESSAGE_ROUTES,
} from "@/modules/journal/constants/journal.constants.ts";
import type { Message } from "@/modules/journal/entities/message.entity.ts";

type MessageRow = {
  readonly id: string;
  readonly orch_id: string;
  readonly kind: string;
  readonly route: string;
  readonly from_agent_id: string | null;
  readonly from_name: string;
  readonly to_agent_id: string | null;
  readonly to_name: string;
  readonly text: string;
  readonly created_at: number;
  readonly delivered_at: number | null;
  readonly via: string | null;
};

const COLUMNS = `id, orch_id, kind, route, from_agent_id, from_name, to_agent_id, to_name, text,
  created_at, delivered_at, via`;

const UPSERT = `INSERT INTO messages (${COLUMNS})
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET delivered_at = excluded.delivered_at, via = excluded.via`;

function pick<T extends string>(
  options: readonly T[],
  value: string | null,
  fallback: T,
): T {
  return options.find((option) => option === value) ?? fallback;
}

function toMessage(row: MessageRow): Message {
  return {
    id: row.id,
    orchestratorId: row.orch_id,
    kind: pick(MESSAGE_KINDS, row.kind, "message"),
    route: pick(MESSAGE_ROUTES, row.route, "relay"),
    fromAgentId: row.from_agent_id,
    fromName: row.from_name,
    toAgentId: row.to_agent_id,
    toName: row.to_name,
    text: row.text,
    createdAt: row.created_at,
    deliveredAt: row.delivered_at,
    via: row.via === null ? null : pick(DELIVERY_VIAS, row.via, "stop"),
  };
}

/** The `messages` projection. */
export class MessageRepository extends Repository {
  byId(id: string): Message | null {
    return this.many(`SELECT ${COLUMNS} FROM messages WHERE id = ?`, [id])[0] ?? null;
  }

  /** What waits to be delivered to an agent, oldest first. */
  pendingFor(agentId: string): readonly Message[] {
    return this.many(
      `SELECT ${COLUMNS} FROM messages
       WHERE to_agent_id = ? AND route = 'direct' AND delivered_at IS NULL
       ORDER BY created_at, id`,
      [agentId],
    );
  }

  save(message: Message): void {
    this.database.run(UPSERT, [
      message.id,
      message.orchestratorId,
      message.kind,
      message.route,
      message.fromAgentId,
      message.fromName,
      message.toAgentId,
      message.toName,
      message.text,
      message.createdAt,
      message.deliveredAt,
      message.via,
    ]);
  }

  private many(sql: string, params: readonly SqlParameter[]): readonly Message[] {
    return this.database.query<MessageRow>(sql, params).map(toMessage);
  }
}
