import type { TelegramPayload } from "@/modules/journal/index.ts";
import {
  SYSTEM_PREFIX,
  SYSTEM_REPLY_HINT,
} from "@/modules/telegram/constants/telegram.constants.ts";
import { escapeHtml } from "@/modules/telegram/utils/escapeHtml.utils.ts";
import { plainSpan } from "@/modules/telegram/utils/span.utils.ts";

/** The escalation the person gets when an orchestrator lets its wakes sit. */
type NotAnswering = Extract<TelegramPayload, { kind: "not_answering" }>;

export function formatNotAnswering(payload: NotAnswering, now: number): string {
  const name = escapeHtml(payload.name);
  const wakes = payload.wakeCount === 1 ? "1 wake is" : `${payload.wakeCount} wakes are`;
  return [
    `${SYSTEM_PREFIX} · orchestrator ${name} is not answering for ${plainSpan(now - payload.oldestAt)}`,
    `${wakes} waiting for it.`,
    `<i>${SYSTEM_REPLY_HINT} ${name}</i>`,
  ].join("\n");
}
