import { Service } from "@/core/base/service.base.ts";
import { AppendService, ProjectionsRepository } from "@/modules/journal/index.ts";
import { DEFAULT_REASON } from "@/modules/wakes/constants/wakes.constants.ts";
import { formatWakeMessage } from "@/modules/wakes/formatters/wakeMessage.formatter.ts";
import type {
  AckedWakes,
  PendingWakes,
  RaisedWake,
} from "@/modules/wakes/types/wakes.typedefs.ts";

/** The wakes API other modules call. Every change goes through the journal, so the
 * reducer owns coalescing, deduplication and the ack chain. */
export class WakesService extends Service {
  private readonly appender = this.makeService(AppendService);
  private readonly projections = this.makeRepository(ProjectionsRepository);

  /** Raises a wake for `(entity, version)`; raising the same pair again returns the
   * first wake. Null when the orchestrator is unknown or closed. */
  raise(
    orchestratorId: string,
    entity: string,
    version: number,
    text: string,
    reason: string = DEFAULT_REASON,
  ): RaisedWake | null {
    const target = this.projections.orchestratorById(orchestratorId);
    if (target === null || target.closedAt !== null) return null;
    const existing = this.projections.wakeByEntity(entity, version);
    if (existing !== null) return { wakeId: existing.id, duplicate: true };
    const appended = this.appender.append(
      {
        type: "WakeRaised",
        orchestratorId,
        entity,
        entityVersion: version,
        reason,
        body: text,
      },
      "daemon:raise",
    );
    return { wakeId: `wk-${appended.seq}`, duplicate: false };
  }

  ack(wakeIds: readonly string[], source: string): AckedWakes {
    const found = this.projections.wakesByIds(wakeIds);
    const known = new Set(found.map((wake) => wake.id));
    const acked = found.filter((wake) => wake.ackedAt === null).map((wake) => wake.id);
    if (acked.length > 0)
      this.appender.append({ type: "WakesAcked", wakeIds: acked }, source);
    return { acked, unknown: wakeIds.filter((id) => !known.has(id)) };
  }

  /** Every open wake of the orchestrator as one message, or null when there is none. */
  pendingFor(orchestratorId: string): PendingWakes | null {
    const orchestrator = this.projections.orchestratorById(orchestratorId);
    const open = this.projections.openWakes(orchestratorId);
    if (orchestrator === null || open.length === 0) return null;
    return {
      wakeIds: open.map((wake) => wake.id),
      text: formatWakeMessage(orchestrator.name, open),
    };
  }

  /** A `UserPromptSubmit` was seen: the session is taking a turn. */
  markBusy(terminalId: string, source: string): void {
    this.appender.append({ type: "TerminalBusy", terminalId }, source);
  }

  /** A `Stop` was seen: the session finished its turn and waits for input. */
  markAtRest(terminalId: string, source: string): void {
    this.appender.append({ type: "TerminalAtRest", terminalId }, source);
  }
}
