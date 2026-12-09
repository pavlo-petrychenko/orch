import { Service } from "@/core/base/service.base.ts";
import {
  byAge,
  isOpen,
  ProjectionsRepository,
  WakeBatchPayloadSchema,
} from "@/modules/journal/index.ts";
import type {
  ChannelHandler,
  ChannelOutcome,
  OutboxRow,
} from "@/modules/outbox/index.ts";
import { formatWakeMessage } from "@/modules/wakes/formatters/wakeMessage.formatter.ts";
import { AtRestService } from "@/modules/wakes/services/atRest.service.ts";
import { DeferralAlarmService } from "@/modules/wakes/services/deferralAlarm.service.ts";
import { SentTextsService } from "@/modules/wakes/services/sentTexts.service.ts";

function wakeIdsOf(rows: readonly OutboxRow[]): readonly string[] {
  const ids = rows.flatMap((row) => {
    const payload = WakeBatchPayloadSchema.safeParse(row.payload);
    return payload.success ? payload.data.wakeIds : [];
  });
  return [...new Set(ids)];
}

/** The `wake` outbox channel: types a batch into the orchestrator's terminal, but only
 * when `AtRestService` says it is at rest, checked right before the send. It never passes `if` or `force`: `if: "idle"` refuses Claude's normal `done`, and
 * `force` would answer a permission dialog. A busy target is deferred, not failed. */
export class WakeDeliveryService extends Service implements ChannelHandler {
  private readonly projections = this.makeRepository(ProjectionsRepository);
  private readonly sentTexts = this.makeShared(SentTextsService);
  private readonly atRest = this.makeService(AtRestService);
  private readonly alarm = this.makeShared(DeferralAlarmService);

  async deliver(rows: readonly OutboxRow[]): Promise<ChannelOutcome> {
    const { herdrCore, logger } = this.gateways;
    const open = this.projections
      .wakesByIds(wakeIdsOf(rows))
      .filter(isOpen)
      .toSorted(byAge);
    if (open.length === 0) return { kind: "drop", reason: "every wake was acked" };
    const orchestratorId = rows[0]?.target ?? "";
    const orchestrator = this.projections.orchestratorById(orchestratorId);
    if (orchestrator === null)
      return { kind: "fail", error: `no orchestrator ${orchestratorId}` };

    const rest = await this.atRest.check(orchestrator.terminalId);
    if (rest.kind === "unreachable") {
      return { kind: "retry", error: rest.error, notBeforeMs: null };
    }
    if (rest.kind === "busy") return this.alarm.defer(rows, rest.reason);

    const { terminalId } = rest;
    const text = formatWakeMessage(orchestrator.name, open);
    this.sentTexts.record(terminalId, text);
    const sent = await herdrCore.terminalSend(terminalId, text);
    if (!sent.ok) {
      if (sent.error.kind === "status_mismatch") {
        return this.alarm.defer(rows, `Herdr refused to type: ${sent.error.message}`);
      }
      return { kind: "retry", error: sent.error.message, notBeforeMs: null };
    }
    logger.info(
      `wake: sent ${open.length} wake(s) to ${orchestrator.name} in ${terminalId}`,
    );
    return { kind: "sent" };
  }
}
