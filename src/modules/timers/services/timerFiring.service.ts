import { Service } from "@/core/base/service.base.ts";
import { formatDurationMs } from "@/core/utils/duration.utils.ts";
import {
  AppendService,
  type DomainEvent,
  DomainEventSchema,
  ProjectionsRepository,
} from "@/modules/journal/index.ts";
import { TimersRepository } from "@/modules/timers/repositories/timers.repository.ts";
import type {
  FireOutcome,
  Ticker,
  TimerRow,
} from "@/modules/timers/types/timers.typedefs.ts";

function decode(payload: string): DomainEvent | null {
  try {
    const parsed = DomainEventSchema.safeParse(JSON.parse(payload));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function describe(timer: TimerRow, event: DomainEvent | null): string {
  const reason = event !== null && "reason" in event ? ` "${event.reason}"` : "";
  return `${timer.id} (${timer.kind}${reason})`;
}

/** Fires due timers once each, oldest first. Marking a timer fired and appending its
 * event share one transaction, so a crash between them cannot fire it twice or lose
 * it. A timer whose entity moved past its version is marked fired and does nothing. */
export class TimerFiringService extends Service implements Ticker {
  readonly name = "timers";
  private readonly timers = this.makeRepository(TimersRepository);
  private readonly projections = this.makeRepository(ProjectionsRepository);
  private readonly appender = this.makeService(AppendService);

  tick(): Promise<void> {
    this.fireDue();
    return Promise.resolve();
  }

  nextDueAt(): number | null {
    return this.timers.nextDueAt();
  }

  /** Fires every overdue timer, for a boot or a clock jump, and says how many. */
  catchUp(reason: string): number {
    const fired = this.fireDue();
    this.gateways.logger.info(
      `timer catch-up (${reason}): ${fired} overdue timer(s) fired`,
    );
    return fired;
  }

  fireDue(): number {
    const now = this.gateways.clock.nowMs();
    let fired = 0;
    for (const timer of this.timers.due(now)) {
      if (this.fireOne(timer, now) === "fired") fired += 1;
    }
    return fired;
  }

  private fireOne(timer: TimerRow, now: number): FireOutcome {
    const { logger } = this.gateways;
    const event = decode(timer.payload);
    let outcome: FireOutcome;
    try {
      outcome = this.database.transaction(() => this.apply(timer, event, now));
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.timers.markFired(timer.id, now);
      logger.error(`timer ${describe(timer, event)} failed and is dropped: ${reason}`);
      return "failed";
    }
    if (outcome === "fired") {
      logger.info(
        `timer ${describe(timer, event)} fired, ${formatDurationMs(now - timer.dueAt)} late`,
      );
    } else if (outcome !== "already_fired") {
      logger.debug(`timer ${describe(timer, event)}: ${outcome}, nothing to do`);
    }
    return outcome;
  }

  private apply(timer: TimerRow, event: DomainEvent | null, now: number): FireOutcome {
    if (this.timers.isFired(timer.id)) return "already_fired";
    this.timers.markFired(timer.id, now);
    if (event === null) return "invalid";
    if (!this.projections.isCurrent(timer.entity, timer.entityVersion)) return "stale";
    this.appender.append(event, `timer:${timer.id}`);
    return "fired";
  }
}
