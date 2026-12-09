import { expect, test } from "bun:test";

import type { TelegramPayload } from "@/modules/journal/index.ts";

import { formatDigest } from "./digest.formatter.ts";

type Digest = Extract<TelegramPayload, { kind: "digest" }>;

const NOW = 100_000_000;

function item(id: string, title: string, ageMs: number): Digest["items"][number] {
  return {
    eventId: id,
    eventKind: "general",
    title,
    orchestratorId: "o1",
    agentId: null,
    createdAt: NOW - ageMs,
  };
}

test("golden: one line per item with no id, the oldest first, and a count of the rest", () => {
  const payload: Digest = {
    kind: "digest",
    day: "2026-12-08",
    total: 3,
    items: [item("ev_1", "Rename a<b>", 3_600_000), item("ev_2", "Tidy docs", 90_000)],
  };

  expect(formatDigest(payload, () => "main", NOW)).toBe(
    [
      "⚙️ orch · 3 items can wait for you",
      "• Rename a&lt;b&gt; <i>main · 1h</i>",
      "• Tidy docs <i>main · 1m</i>",
      "…and 1 more in the orch queue",
    ].join("\n"),
  );
});

test("a single item reads as a singular and shows no remainder", () => {
  const payload: Digest = {
    kind: "digest",
    day: "2026-12-08",
    total: 1,
    items: [item("ev_1", "Tidy docs", 5000)],
  };

  expect(formatDigest(payload, () => "main › billing", NOW)).toBe(
    "⚙️ orch · 1 item can wait for you\n• Tidy docs <i>main › billing · <1m</i>",
  );
});
