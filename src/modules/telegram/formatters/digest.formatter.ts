import type { TelegramPayload } from "@/modules/journal/index.ts";
import { SYSTEM_PREFIX } from "@/modules/telegram/constants/telegram.constants.ts";
import { escapeHtml } from "@/modules/telegram/utils/escapeHtml.utils.ts";
import { compactSpan } from "@/modules/telegram/utils/span.utils.ts";

type Digest = Extract<TelegramPayload, { kind: "digest" }>;
type DigestItem = Digest["items"][number];

/** The morning list of P3 events that can wait: one line each, the oldest first, and
 * how many more the queue holds when the list was cut. It names no event id: an event
 * is answered from its own message, never from a list. */
export function formatDigest(
  payload: Digest,
  fromOf: (item: DigestItem) => string,
  now: number,
): string {
  const lines = payload.items.map(
    (item) =>
      `• ${escapeHtml(item.title)} <i>${escapeHtml(fromOf(item))} · ${compactSpan(now - item.createdAt)}</i>`,
  );
  const more = payload.total - payload.items.length;
  return [
    `${SYSTEM_PREFIX} · ${payload.total} ${payload.total === 1 ? "item" : "items"} can wait for you`,
    ...lines,
    ...(more > 0 ? [`…and ${more} more in the orch queue`] : []),
  ].join("\n");
}
