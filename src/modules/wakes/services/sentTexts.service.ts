import { Service } from "@/core/base/service.base.ts";
import { SENT_TEXT_TTL_MS } from "@/modules/wakes/constants/wakes.constants.ts";

type Sent = { readonly terminalId: string; readonly text: string; readonly at: number };

function normalized(text: string): string {
  return text.replaceAll(/\s+/g, " ").trim();
}

/** The texts orch typed into terminals in the last two minutes. A `UserPromptSubmit`
 * that matches one is orch's own delivery, not a person typing. One instance per
 * daemon (`makeShared`). */
export class SentTextsService extends Service {
  private sent: readonly Sent[] = [];

  record(terminalId: string, text: string): void {
    const now = this.gateways.clock.nowMs();
    this.sent = [...this.fresh(now), { terminalId, text: normalized(text), at: now }];
  }

  wasSent(terminalId: string, text: string): boolean {
    const wanted = normalized(text);
    return this.fresh(this.gateways.clock.nowMs()).some(
      (sent) => sent.terminalId === terminalId && sent.text === wanted,
    );
  }

  private fresh(now: number): readonly Sent[] {
    return this.sent.filter((sent) => now - sent.at <= SENT_TEXT_TTL_MS);
  }
}
