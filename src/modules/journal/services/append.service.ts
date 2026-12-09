import { Service } from "@/core/base/service.base.ts";
import { reduce } from "@/modules/journal/reducers/root.reducer.ts";
import { EffectsRepository } from "@/modules/journal/repositories/effects.repository.ts";
import { EventLogRepository } from "@/modules/journal/repositories/eventLog.repository.ts";
import { StateSliceRepository } from "@/modules/journal/repositories/stateSlice.repository.ts";
import type { DomainEvent } from "@/modules/journal/schemas/domainEvent.schema.ts";
import type { AppendResult } from "@/modules/journal/types/journal.typedefs.ts";
import { journalTimingsFrom } from "@/modules/journal/utils/chainSchedule.utils.ts";

/** The one way state changes: in a single SQLite transaction, append the event, run
 * the root reducer over the slice it touches, write back the changed entities and
 * schedule the effects. Synchronous on purpose, so a caller can put it inside its own
 * transaction (a timer marks itself fired in the same one). */
export class AppendService extends Service {
  private readonly log = this.makeRepository(EventLogRepository);
  private readonly slices = this.makeRepository(StateSliceRepository);
  private readonly effects = this.makeRepository(EffectsRepository);

  append(event: DomainEvent, source: string): AppendResult {
    const now = this.gateways.clock.nowMs();
    return this.database.transaction(() => {
      const seq = this.log.insert(now, event, source);
      const before = this.slices.load(event);
      const reduced = reduce(
        before,
        { seq, at: now, source, event },
        now,
        journalTimingsFrom(this.config),
      );
      this.slices.save(before, reduced.state);
      const timerIds: string[] = [];
      const outboxIds: string[] = [];
      reduced.effects.forEach((effect, index) => {
        if (effect.kind === "timer") {
          const id = `tm-${seq}-${index}`;
          this.effects.insertTimer(id, effect);
          timerIds.push(id);
          return;
        }
        const id = `ob-${seq}-${index}`;
        this.effects.insertOutbox(id, effect);
        outboxIds.push(id);
      });
      return { seq, state: reduced.state, timerIds, outboxIds };
    });
  }
}
