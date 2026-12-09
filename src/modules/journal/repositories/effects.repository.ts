import { Repository } from "@/core/base/repository.base.ts";
import type {
  OutboxEffect,
  TimerEffect,
} from "@/modules/journal/types/journal.typedefs.ts";

const INSERT_TIMER =
  "INSERT INTO timers (id, due_at, kind, entity, entity_version, payload) VALUES (?, ?, ?, ?, ?, ?)";
const INSERT_OUTBOX =
  "INSERT INTO outbox (id, channel, target, payload, dedup_key, next_at) VALUES (?, ?, ?, ?, ?, ?)";

/** Writes a reduction's effects: a timer row whose payload is the event to append when
 * it fires, and an outbox row to deliver. From then on the timers and outbox modules
 * own the rows. */
export class EffectsRepository extends Repository {
  insertTimer(id: string, effect: TimerEffect): void {
    this.database.run(INSERT_TIMER, [
      id,
      effect.dueAt,
      effect.timerKind,
      effect.entity,
      effect.entityVersion,
      JSON.stringify(effect.event),
    ]);
  }

  insertOutbox(id: string, effect: OutboxEffect): void {
    this.database.run(INSERT_OUTBOX, [
      id,
      effect.channel,
      effect.target,
      JSON.stringify(effect.payload),
      id,
      effect.nextAt,
    ]);
  }
}
