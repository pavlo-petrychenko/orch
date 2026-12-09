import { expect, test } from "bun:test";

import {
  clipText,
  formatAnswered,
  formatAsked,
  formatChose,
  formatKeptOpen,
  formatNotChosen,
  formatRefused,
  formatToldOrchestrator,
} from "./replyOutcome.formatter.ts";

test("golden: each confirmation is one short line that shows the words and no id", () => {
  expect(formatAnswered("B", false)).toBe("✓ Answered: B");
  expect(formatAnswered("first\nsecond", true)).toBe(
    "✓ Answered, kept open: first second",
  );
  expect(formatKeptOpen("go on", false)).toBe("✓ Answered, kept open: go on");
  expect(formatKeptOpen("go on", true)).toBe(
    "✓ Answered, the agent was told to keep it open: go on",
  );
  expect(formatAsked("why?")).toBe("✓ Asked: why?");
  expect(formatToldOrchestrator("voice<sdr>", "restart it")).toBe(
    "✓ Sent to voice&lt;sdr&gt;: restart it",
  );
  expect(formatRefused("a < b")).toBe("✗ a &lt; b");
});

test("a pressed button adds one line to the message, below its text", () => {
  expect(formatChose("<b>x</b>", "B")).toBe("<b>x</b>\n\n✓ You chose: B");
  expect(formatNotChosen("<b>x</b>", "event ev-1 is resolved")).toBe(
    "<b>x</b>\n\n✗ event ev-1 is resolved",
  );
});

test("long words are cut to 60 characters with an ellipsis, and markup in them is escaped", () => {
  expect(clipText("a".repeat(100), 10)).toBe("aaaaaaaaa…");
  expect(clipText("short", 10)).toBe("short");
  expect(formatAnswered("x".repeat(100), false)).toBe(`✓ Answered: ${"x".repeat(59)}…`);
  expect(formatAnswered("<b>", false)).toBe("✓ Answered: &lt;b&gt;");
});
