import { expect, test } from "bun:test";

import { formatAgentText } from "./agentText.formatter.ts";

test("golden: the words of an agent are a name and a quote, with the rule for a reply", () => {
  expect(formatAgentText("support", "I checked both.\nOne number is enough.", true)).toBe(
    [
      "💬 <b>support</b>:",
      "<blockquote>I checked both.\nOne number is enough.</blockquote>",
      "<i>Reply to continue the thread · use buttons to answer</i>",
    ].join("\n"),
  );
});

test("with no buttons the foot only says a reply goes on with the thread", () => {
  expect(formatAgentText("support › lane", "ok", false)).toBe(
    "💬 <b>support › lane</b>:\n<blockquote>ok</blockquote>\n<i>Reply to continue the thread</i>",
  );
});

test("the name and the text are escaped, and a very long text is cut", () => {
  const text = formatAgentText("a<b>", `x < y ${"z".repeat(4000)}`, false);

  expect(text).toContain("💬 <b>a&lt;b&gt;</b>:");
  expect(text).toContain("<blockquote>x &lt; y ");
  expect(text).toContain("…</blockquote>");
  expect(text.length).toBeLessThan(3200);
});
