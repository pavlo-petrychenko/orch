import { Repository } from "@/core/base/repository.base.ts";
import { MESSAGE_KEEP_MS } from "@/modules/telegram/constants/telegram.constants.ts";
import type {
  TelegramMessage,
  TelegramMessageKind,
} from "@/modules/telegram/types/telegram.typedefs.ts";

type Row = {
  message_id: number;
  kind: TelegramMessageKind;
  event_id: string | null;
  orch_id: string | null;
  html: string;
  detail: string | null;
  created_at: number;
};

const COLUMNS = "message_id, kind, event_id, orch_id, html, detail, created_at";

function toMessage(row: Row): TelegramMessage {
  return {
    messageId: row.message_id,
    kind: row.kind,
    eventId: row.event_id,
    orchestratorId: row.orch_id,
    html: row.html,
    detail: row.detail,
    createdAt: row.created_at,
  };
}

/** `telegram_messages`: the Telegram message id of every message orch sent, and what it
 * is about. Telegram's ids exist nowhere else, so the table is not a projection. */
export class TelegramMessageRepository extends Repository {
  record(message: TelegramMessage): void {
    this.database.run(
      `INSERT OR REPLACE INTO telegram_messages (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        message.messageId,
        message.kind,
        message.eventId,
        message.orchestratorId,
        message.html,
        message.detail,
        message.createdAt,
      ],
    );
    this.database.run("DELETE FROM telegram_messages WHERE created_at < ?", [
      message.createdAt - MESSAGE_KEEP_MS,
    ]);
  }

  byId(messageId: number): TelegramMessage | null {
    const row = this.database.query<Row>(
      `SELECT ${COLUMNS} FROM telegram_messages WHERE message_id = ?`,
      [messageId],
    )[0];
    return row === undefined ? null : toMessage(row);
  }

  /** The newest message of the event of that kind, or null when none was sent. */
  latestOfEvent(eventId: string, kind: TelegramMessageKind): TelegramMessage | null {
    const row = this.database.query<Row>(
      `SELECT ${COLUMNS} FROM telegram_messages WHERE event_id = ? AND kind = ? ORDER BY message_id DESC LIMIT 1`,
      [eventId, kind],
    )[0];
    return row === undefined ? null : toMessage(row);
  }

  /** Whether the event was ever sent to the chat. */
  hasEvent(eventId: string): boolean {
    return (
      this.database.query<{ one: number }>(
        "SELECT 1 AS one FROM telegram_messages WHERE event_id = ? AND kind = 'event' LIMIT 1",
        [eventId],
      ).length > 0
    );
  }

  setHtml(messageId: number, html: string): void {
    this.database.run("UPDATE telegram_messages SET html = ? WHERE message_id = ?", [
      html,
      messageId,
    ]);
  }
}
