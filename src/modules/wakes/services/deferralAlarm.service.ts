import { Service } from "@/core/base/service.base.ts";
import { AgentRepository, ProjectionsRepository } from "@/modules/journal/index.ts";
import type { ChannelOutcome, OutboxRow } from "@/modules/outbox/index.ts";
import {
  DELIVERY_STUCK_ENTITY,
  DELIVERY_STUCK_REASON,
  MS_PER_SECOND,
  STALE_DEFERRAL_MS,
} from "@/modules/wakes/constants/wakes.constants.ts";
import { WakesService } from "@/modules/wakes/services/wakes.service.ts";

type Watched = {
  readonly since: number;
  readonly lastSeen: number;
  readonly alarmed: boolean;
};

const AGENT_PREFIX = "agent:";
const ORCH_PREFIX = "orch:";
const MINUTES = STALE_DEFERRAL_MS / 60_000;

/** Defers outbox rows a channel cannot type yet, and says so when that goes on for
 * more than ten minutes: a warning in the log, once per row, and a wake to the
 * orchestrator of the agent that does not get its message. A row to an orchestrator
 * (or a wake batch) only logs: a wake to the orchestrator that is stuck cannot get
 * through either. One instance per daemon (`makeShared`); a restart restarts the
 * ten minutes, and the wake stays one per row because the journal dedups it. */
export class DeferralAlarmService extends Service {
  private readonly agents = this.makeRepository(AgentRepository);
  private readonly projections = this.makeRepository(ProjectionsRepository);
  private readonly wakes = this.makeService(WakesService);
  private watched: ReadonlyMap<string, Watched> = new Map();

  /** The `defer` outcome for rows that wait for the terminal, one tick from now. */
  defer(rows: readonly OutboxRow[], reason: string): ChannelOutcome {
    const now = this.gateways.clock.nowMs();
    this.watch(rows, reason, now);
    return { kind: "defer", untilMs: now + this.config.timers.tickS * MS_PER_SECOND };
  }

  private watch(rows: readonly OutboxRow[], reason: string, now: number): void {
    const kept = [...this.watched].filter(
      ([, seen]) => now - seen.lastSeen < 6 * STALE_DEFERRAL_MS,
    );
    const next = new Map<string, Watched>(kept);
    for (const row of rows) {
      const before = next.get(row.id);
      const since = before?.since ?? now;
      const due = now - since >= STALE_DEFERRAL_MS;
      const alarmed = before?.alarmed === true || due;
      if (due && before?.alarmed !== true) this.alarm(row, reason);
      next.set(row.id, { since, lastSeen: now, alarmed });
    }
    this.watched = next;
  }

  private alarm(row: OutboxRow, reason: string): void {
    const name = this.recipientName(row);
    const text = `cannot deliver to ${name} for ${MINUTES} min: ${reason}`;
    this.gateways.logger.warn(`outbox ${row.id} (${row.channel}): ${text}`);
    if (!row.target.startsWith(AGENT_PREFIX)) return;
    const agent = this.agents.byId(row.target.slice(AGENT_PREFIX.length));
    if (agent === null) return;
    this.wakes.raise(
      agent.orchestratorId,
      `${DELIVERY_STUCK_ENTITY}:${row.id}`,
      1,
      text,
      DELIVERY_STUCK_REASON,
    );
  }

  private recipientName(row: OutboxRow): string {
    if (row.target.startsWith(AGENT_PREFIX)) {
      const agent = this.agents.byId(row.target.slice(AGENT_PREFIX.length));
      return agent?.name ?? row.target;
    }
    const orchestratorId = row.target.startsWith(ORCH_PREFIX)
      ? row.target.slice(ORCH_PREFIX.length)
      : row.target;
    return this.projections.orchestratorById(orchestratorId)?.name ?? row.target;
  }
}
