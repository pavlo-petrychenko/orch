import { Service } from "@/core/base/service.base.ts";
import {
  BACKOFF_FIRST_MS,
  BACKOFF_MAX_MS,
  MIN_POLL_MS,
  POLL_TIMEOUT_S,
} from "@/modules/telegram/constants/telegram.constants.ts";
import { TelegramOffsetRepository } from "@/modules/telegram/repositories/telegramOffset.repository.ts";
import { TelegramInboxService } from "@/modules/telegram/services/telegramInbox.service.ts";

const MS_PER_SECOND = 1000;

type PollFailure = {
  readonly kind: string;
  readonly message: string;
  readonly retryAfterSeconds: number | null;
};

/** Reads what the person writes to the bot: its own long-poll loop, apart from the daemon's
 * ticker loop, since one call waits up to `POLL_TIMEOUT_S`. It runs only when
 * `telegram.replies` is on and a chat and a token source are set; turning replies off
 * ends it at the end of the call, turning them on needs a restart.
 *
 * The offset moves after each update is applied, so a crash repeats at most the update
 * it was in (a repeated answer is refused as already answered). After an error the wait
 * doubles up to `BACKOFF_MAX_MS`; each kind of error is logged once until a poll works
 * again, so an outage is one line, not one a minute. */
export class TelegramPollerService extends Service {
  private readonly offsets = this.makeRepository(TelegramOffsetRepository);
  private readonly inbox = this.makeService(TelegramInboxService);
  private controller: AbortController | null = null;
  private running: Promise<void> | null = null;
  private finish: () => void = () => undefined;
  private failures = 0;
  private readonly loggedKinds = new Set<string>();

  enabled(): boolean {
    const { replies, chatId, tokenFile, tokenEnv } = this.config.telegram;
    return replies && chatId !== null && (tokenFile !== null || tokenEnv !== null);
  }

  /** `onApplied` runs after each answer that went in, so the daemon can deliver it now. */
  start(onApplied: () => void): void {
    if (this.running !== null || !this.enabled()) return;
    const controller = new AbortController();
    this.controller = controller;
    this.running = new Promise((resolve) => {
      this.finish = resolve;
    });
    void this.step(controller.signal, onApplied);
  }

  /** Ends the call that is waiting, and returns once the update in hand is applied. */
  async stop(): Promise<void> {
    this.controller?.abort();
    await this.running;
    this.controller = null;
    this.running = null;
  }

  /** One poll and what it found applied; the wait before the next one. */
  async pollOnce(signal: AbortSignal, onApplied: () => void): Promise<number> {
    const startedAt = this.gateways.clock.nowMs();
    const polled = await this.gateways.telegramHttp.getUpdates(
      this.offsets.get(),
      POLL_TIMEOUT_S,
      signal,
    );
    if (signal.aborted) return 0;
    if (!polled.ok) return this.failed(polled.error);
    this.recovered();
    await polled.value.reduce(
      (previous, update) =>
        previous.then(async () => {
          if (await this.inbox.apply(update.body)) onApplied();
          this.offsets.set(update.updateId + 1);
        }),
      Promise.resolve(),
    );
    const tookMs = this.gateways.clock.nowMs() - startedAt;
    return polled.value.length === 0 && tookMs < MIN_POLL_MS ? MIN_POLL_MS - tookMs : 0;
  }

  /** One pass, then the next: each pass schedules the following one, so no promise
   * chain grows while the daemon runs. */
  private async step(signal: AbortSignal, onApplied: () => void): Promise<void> {
    if (signal.aborted || !this.enabled()) {
      this.finish();
      return;
    }
    const waitMs = await this.pollGuarded(signal, onApplied);
    if (waitMs > 0) await this.gateways.clock.sleepMs(waitMs, signal);
    void this.step(signal, onApplied);
  }

  private async pollGuarded(signal: AbortSignal, onApplied: () => void): Promise<number> {
    try {
      return await this.pollOnce(signal, onApplied);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return this.failed({ kind: "internal", message, retryAfterSeconds: null });
    }
  }

  private failed(failure: PollFailure): number {
    this.failures += 1;
    const backoffMs = Math.min(
      BACKOFF_FIRST_MS * 2 ** (this.failures - 1),
      BACKOFF_MAX_MS,
    );
    const waitMs = Math.min(
      Math.max(backoffMs, (failure.retryAfterSeconds ?? 0) * MS_PER_SECOND),
      BACKOFF_MAX_MS,
    );
    if (!this.loggedKinds.has(failure.kind)) {
      this.loggedKinds.add(failure.kind);
      this.gateways.logger.warn(
        `telegram: polling failed (${failure.kind}): ${failure.message}; trying again in ${Math.round(waitMs / MS_PER_SECOND)}s, and again with longer waits`,
      );
    }
    return waitMs;
  }

  private recovered(): void {
    if (this.failures === 0) return;
    this.gateways.logger.info("telegram: polling works again");
    this.failures = 0;
    this.loggedKinds.clear();
  }
}
