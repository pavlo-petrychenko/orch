import { Repository } from "@/core/base/repository.base.ts";
import { META_TELEGRAM_OFFSET } from "@/modules/telegram/constants/telegram.constants.ts";

const SELECT = "SELECT value FROM meta WHERE key = ?";
const UPSERT =
  "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value";

/** Where the bot's updates are read from: the id of the next update to ask for, in the
 * daemon's `meta` table. Telegram forgets an update once a later offset is asked for, so
 * this is all that stands between a restart and a repeated or a lost answer. */
export class TelegramOffsetRepository extends Repository {
  /** Null before the first update was handled: ask for everything that waits. */
  get(): number | null {
    const row = this.database.query<{ value: string }>(SELECT, [META_TELEGRAM_OFFSET])[0];
    const offset = row === undefined ? Number.NaN : Number(row.value);
    return Number.isInteger(offset) ? offset : null;
  }

  set(offset: number): void {
    this.database.run(UPSERT, [META_TELEGRAM_OFFSET, String(offset)]);
  }
}
