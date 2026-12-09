import { expect, test } from "bun:test";

import type { EventMessageView } from "@/modules/telegram/types/telegram.typedefs.ts";

import { clipContext, formatEventMessage, sourceLine } from "./eventPing.formatter.ts";

const HOUR = 3_600_000;

function view(overrides: Partial<EventMessageView> = {}): EventMessageView {
  return {
    eventId: "ev-abc123",
    eventKind: "question",
    priority: 1,
    title: "Which phone lines?",
    context: "The rollout needs a number for both queues.",
    orchestrator: "support",
    agent: "checkout-rollout",
    waitedMs: 2 * HOUR,
    repeat: false,
    options: [
      { key: "A", label: "One shared number", rec: true },
      { key: "B", label: "A number per queue", rec: false },
    ],
    ...overrides,
  };
}

test("golden: a question is a kind line, a bold title, a dim line, context, options and a hint", () => {
  expect(formatEventMessage(view())).toBe(
    [
      "❓ Question · P1",
      "<b>Which phone lines?</b>",
      "<i>support › checkout-rollout · waiting 2h</i>",
      "",
      "The rollout needs a number for both queues.",
      "",
      "<b>A</b> — One shared number ⭐",
      "<b>B</b> — A number per queue",
      "",
      "<i>Reply to answer in your own words</i>",
      "<code>ev-abc123</code>",
    ].join("\n"),
  );
});

test("golden: a go event reads as a go, and an orchestrator's own event has no agent", () => {
  expect(
    formatEventMessage(
      view({
        eventKind: "go",
        priority: 2,
        agent: null,
        waitedMs: 20 * 60_000,
        options: [],
      }),
    ),
  ).toBe(
    [
      "🚀 Go · P2",
      "<b>Which phone lines?</b>",
      "<i>support · waiting 20m</i>",
      "",
      "The rollout needs a number for both queues.",
      "",
      "<i>Reply to answer in your own words</i>",
      "<code>ev-abc123</code>",
    ].join("\n"),
  );
});

test("golden: a re-ping is the same message with the wait on top", () => {
  expect(formatEventMessage(view({ repeat: true, waitedMs: 6 * HOUR }))).toBe(
    [
      "⏰ Still waiting · 6h",
      "❓ Question · P1",
      "<b>Which phone lines?</b>",
      "<i>support › checkout-rollout</i>",
      "",
      "The rollout needs a number for both queues.",
      "",
      "<b>A</b> — One shared number ⭐",
      "<b>B</b> — A number per queue",
      "",
      "<i>Reply to answer in your own words</i>",
      "<code>ev-abc123</code>",
    ].join("\n"),
  );
});

test.each([
  ["manual_action", "🛠 Manual action · P1", "Reply to answer in your own words"],
  ["review", "🔎 Review · P1", "Reply to answer in your own words"],
  ["general", "📣 General · P1", "Reply to answer in your own words"],
  ["permission", "🔐 Permission · P1", "Allow or deny it in the orch queue"],
  ["plan_review", "📝 Plan review · P1", "Decide it in plan review"],
] as const)(
  "golden: the %s kind has its own icon and its own last line",
  (kind, head, hint) => {
    const text = formatEventMessage(view({ eventKind: kind, options: [] }));

    expect(text.split("\n")[0]).toBe(head);
    expect(text).toContain(`<i>${hint}</i>\n<code>ev-abc123</code>`);
  },
);

test("every value is escaped, and the id is the only raw id on the message", () => {
  const text = formatEventMessage(
    view({
      title: "a<b> & c",
      context: "x < y",
      orchestrator: "o&o",
      agent: "<a>",
      options: [{ key: "A", label: "<i>", rec: false }],
    }),
  );

  expect(text).toContain("<b>a&lt;b&gt; &amp; c</b>");
  expect(text).toContain("x &lt; y");
  expect(text).toContain("<i>o&amp;o › &lt;a&gt; · waiting 2h</i>");
  expect(text).toContain("<b>A</b> — &lt;i&gt;");
});

test("a long context is cut with an ellipsis, and a missing one leaves no empty block", () => {
  const long = clipContext("word ".repeat(300));

  expect(long.length).toBe(600);
  expect(long.endsWith("…")).toBe(true);
  expect(clipContext("short\n\n\n\n\nnext")).toBe("short\n\nnext");
  expect(formatEventMessage(view({ context: "", options: [] }))).not.toContain("\n\n\n");
});

test("the source is the orchestrator, then the agent", () => {
  expect(sourceLine("main", "lane")).toBe("main › lane");
  expect(sourceLine("main", null)).toBe("main");
});
