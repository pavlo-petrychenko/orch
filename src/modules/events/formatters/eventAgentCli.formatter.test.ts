import { expect, test } from "bun:test";

import {
  askReplyArgs,
  eventWaitArgs,
  formatAskReply,
  formatEventWait,
} from "./eventAgentCli.formatter.ts";

test("ask-reply takes the event, then the words with or without quotes", () => {
  expect(askReplyArgs(["ev-3", "because", "it", "is", "cheaper"])).toEqual({
    ok: true,
    value: { id: "ev-3", text: "because it is cheaper" },
  });
  expect(askReplyArgs(["ev-3", "because it is cheaper"])).toEqual({
    ok: true,
    value: { id: "ev-3", text: "because it is cheaper" },
  });
});

test("ask-reply --working, anywhere on the line, takes the question as work", () => {
  expect(askReplyArgs(["ev-3", "--working", "on", "it"])).toEqual({
    ok: true,
    value: { id: "ev-3", text: "on it", working: true },
  });
  expect(askReplyArgs(["--working", "ev-3", "on it"])).toEqual({
    ok: true,
    value: { id: "ev-3", text: "on it", working: true },
  });
});

test("ask-reply with no event or no words shows the usage", () => {
  for (const tokens of [[], ["ev-3"], ["ev-3", " "]]) {
    expect(askReplyArgs(tokens)).toEqual({
      ok: false,
      error: { message: 'usage: orch ask-reply <event> [--working] "<text>"' },
    });
  }
});

test("event-wait takes the event and an optional timeout in seconds", () => {
  expect(eventWaitArgs(["ev-3"])).toEqual({ ok: true, value: { id: "ev-3" } });
  expect(eventWaitArgs(["--timeout", "90", "ev-3"])).toEqual({
    ok: true,
    value: { id: "ev-3", timeout: 90 },
  });
  for (const tokens of [
    [],
    ["--timeout", "90"],
    ["ev-3", "--timeout", "soon"],
    ["ev-3", "--timeout", "0"],
  ]) {
    expect(eventWaitArgs(tokens)).toEqual({
      ok: false,
      error: { message: "usage: orch event-wait <event> [--timeout <seconds>]" },
    });
  }
});

test("golden: the answers print the way the MCP result reads", () => {
  expect(
    formatAskReply({ id: "ev-3", askId: "as-1", note: "sent; the event stays open" }),
  ).toEqual(["ev-3 as-1: sent; the event stays open"]);
  expect(
    formatEventWait({
      id: "ev-3",
      status: "answered",
      state: "answered",
      answer: null,
      asks: [],
      message: "orch: the user answered event ev-3",
    }),
  ).toEqual(["ev-3 answered (answered): orch: the user answered event ev-3"]);
});
