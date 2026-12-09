import { expect, test } from "bun:test";

import { formatAgentMessage, messageArgs } from "./agentMessage.formatter.ts";

test("the words after the target are the text, with or without quotes", () => {
  expect(messageArgs(["api", "the", "schema", "is", "ready"])).toEqual({
    ok: true,
    value: { to: "api", text: "the schema is ready" },
  });
  expect(messageArgs(["orchestrator", "build is red"])).toEqual({
    ok: true,
    value: { to: "orchestrator", text: "build is red" },
  });
});

test("a target with no words, or no target, shows the usage", () => {
  for (const tokens of [[], ["api"], ["api", "  "]]) {
    expect(messageArgs(tokens)).toEqual({
      ok: false,
      error: { message: 'usage: orch message <to> "<text>"' },
    });
  }
});

test("golden: the answer is one line with the id, both ends and what happens next", () => {
  expect(
    formatAgentMessage({
      id: "ms-9",
      from: "lane",
      to: "api",
      route: "direct",
      message: "sent",
    }),
  ).toEqual(["ms-9 lane -> api: sent"]);
});
