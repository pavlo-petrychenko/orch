import { Service } from "@/core/base/service.base.ts";
import { reduce } from "@/modules/journal/reducers/root.reducer.ts";
import { EventLogRepository } from "@/modules/journal/repositories/eventLog.repository.ts";
import { StateSliceRepository } from "@/modules/journal/repositories/stateSlice.repository.ts";
import type { RebuildCounts } from "@/modules/journal/types/journal.typedefs.ts";
import { journalTimingsFrom } from "@/modules/journal/utils/chainSchedule.utils.ts";
import { emptyState } from "@/modules/journal/utils/domainState.utils.ts";

/** Empties the projections and replays the whole log into them, in one transaction.
 * The effects of the replay are dropped: timers and outbox rows already happened. */
export class RebuildService extends Service {
  private readonly log = this.makeRepository(EventLogRepository);
  private readonly slices = this.makeRepository(StateSliceRepository);

  rebuild(): RebuildCounts {
    const timings = journalTimingsFrom(this.config);
    return this.database.transaction(() => {
      const events = this.log.all();
      this.slices.clear();
      let state = emptyState();
      for (const stored of events)
        state = reduce(state, stored, stored.at, timings).state;
      this.slices.save(emptyState(), state);
      return {
        events: events.length,
        orchestrators: state.orchestrators.size,
        wakes: state.wakes.size,
        chains: state.chains.size,
        terminals: state.terminals.size,
        agents: state.agents.size,
        queueEvents: state.events.size,
      };
    });
  }
}
