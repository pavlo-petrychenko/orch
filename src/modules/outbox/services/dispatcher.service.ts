import { Service } from "@/core/base/service.base.ts";
import { OutboxRepository } from "@/modules/outbox/repositories/outbox.repository.ts";
import type {
  ChannelHandlers,
  ChannelOutcome,
  ChannelResult,
  OutboxRow,
} from "@/modules/outbox/types/outbox.typedefs.ts";
import { backoffMs } from "@/modules/outbox/utils/backoff.utils.ts";

function groupByTarget(rows: readonly OutboxRow[]): readonly (readonly OutboxRow[])[] {
  const groups = new Map<string, OutboxRow[]>();
  for (const row of rows) {
    const key = `${row.channel}\u0000${row.target}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.values()];
}

/** Delivers due outbox rows through the channel handlers it is given, one group per
 * (channel, target), and records how each attempt ended. A failed attempt backs off
 * along `outbox.backoff_s`; when that runs out the row is marked failed. */
export class DispatcherService extends Service {
  readonly name = "outbox";
  private readonly outbox = this.makeRepository(OutboxRepository);
  private handlers: ChannelHandlers = new Map();

  /** The channels this dispatcher delivers; a row of any other channel waits. */
  use(handlers: ChannelHandlers): this {
    this.handlers = handlers;
    return this;
  }

  async tick(): Promise<void> {
    await this.dispatchDue();
  }

  nextDueAt(): number | null {
    return this.outbox.nextDueAt();
  }

  /** Delivers each due group in turn, never two at once, so a channel's rate limit
   * sees the sends in order. Returns how many rows were handled. */
  async dispatchDue(): Promise<number> {
    const groups = groupByTarget(this.outbox.due(this.gateways.clock.nowMs()));
    const handled = await groups.reduce(
      (previous, group) =>
        previous.then(async (count) => count + (await this.dispatchGroup(group))),
      Promise.resolve(0),
    );
    return handled;
  }

  private async dispatchGroup(group: readonly OutboxRow[]): Promise<number> {
    const first = group[0];
    const handler = first === undefined ? undefined : this.handlers.get(first.channel);
    if (handler === undefined) return 0;
    let result: ChannelResult;
    try {
      result = await handler.deliver(group);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      result = { kind: "retry", error: reason, notBeforeMs: null };
    }
    group.forEach((row, index) => {
      const outcome = result.kind === "each" ? result.outcomes[index] : result;
      this.record(
        row,
        outcome ?? {
          kind: "retry",
          error: "the channel gave no outcome",
          notBeforeMs: null,
        },
      );
    });
    return group.length;
  }

  private record(row: OutboxRow, outcome: ChannelOutcome): void {
    const now = this.gateways.clock.nowMs();
    const { logger } = this.gateways;
    switch (outcome.kind) {
      case "sent":
        this.outbox.markSent(row.id, now);
        break;
      case "defer":
        this.outbox.defer(row.id, outcome.untilMs);
        break;
      case "drop":
        this.outbox.drop(row.id, now, outcome.reason);
        break;
      case "fail":
        this.outbox.fail(row.id, row.attempts + 1, now, outcome.error);
        logger.error(`outbox ${row.id} (${row.channel}) failed: ${outcome.error}`);
        break;
      case "retry": {
        const attempts = row.attempts + 1;
        const wait = backoffMs(attempts, this.config.outbox.backoffS);
        if (wait === null) {
          this.outbox.fail(row.id, attempts, now, outcome.error);
          logger.error(
            `outbox ${row.id} (${row.channel}) gave up after ${attempts} attempts: ${outcome.error}`,
          );
          break;
        }
        this.outbox.retry(
          row.id,
          attempts,
          Math.max(now + wait, outcome.notBeforeMs ?? 0),
          outcome.error,
        );
        logger.warn(
          `outbox ${row.id} (${row.channel}) attempt ${attempts} failed: ${outcome.error}`,
        );
        break;
      }
    }
  }
}
