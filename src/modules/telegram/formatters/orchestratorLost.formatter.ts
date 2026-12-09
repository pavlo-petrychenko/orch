import type { TelegramPayload } from "@/modules/journal/index.ts";
import {
  SYSTEM_PREFIX,
  SYSTEM_REPLY_HINT,
} from "@/modules/telegram/constants/telegram.constants.ts";
import { escapeHtml } from "@/modules/telegram/utils/escapeHtml.utils.ts";

type OrchestratorLost = Extract<TelegramPayload, { kind: "orchestrator_lost" }>;

/** Sent at once: an orchestrator whose terminal is gone cannot be woken at all. */
export function formatOrchestratorLost(payload: OrchestratorLost): string {
  const name = escapeHtml(payload.name);
  return [
    `${SYSTEM_PREFIX} · orchestrator ${name} lost its terminal`,
    "Nothing can wake it until it registers again.",
    `<i>${SYSTEM_REPLY_HINT} ${name}</i>`,
  ].join("\n");
}
