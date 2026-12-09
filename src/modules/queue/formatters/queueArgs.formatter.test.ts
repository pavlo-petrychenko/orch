import { expect, test } from "bun:test";

import {
  allowArgs,
  answerArgs,
  askArgs,
  denyArgs,
  keepArgs,
  snoozeArgs,
} from "./queueArgs.formatter.ts";

const usage = (text: string) => ({
  ok: false as const,
  error: { message: `usage: orch ${text}` },
});

test("answer takes an event and the rest of the line, joined", () => {
  expect(answerArgs(["ev_1", "A"])).toEqual({
    ok: true,
    value: { id: "ev_1", text: "A" },
  });
  expect(answerArgs(["ev_1", "use", "sqlite", "then"])).toEqual({
    ok: true,
    value: { id: "ev_1", text: "use sqlite then" },
  });
  const answerUsage = usage("answer <event> [--text] [--keep-open] <option or text>");
  expect(answerArgs(["ev_1"])).toEqual(answerUsage);
  expect(answerArgs([])).toEqual(answerUsage);
  expect(answerArgs(["ev_1", "--keep-open"])).toEqual(answerUsage);
});

test("answer reads --text and --keep-open from anywhere on the line", () => {
  expect(answerArgs(["ev_1", "--text", "a", "bit", "more"])).toEqual({
    ok: true,
    value: { id: "ev_1", text: "a bit more", free: true },
  });
  expect(answerArgs(["--keep-open", "ev_1", "look", "into", "it", "--text"])).toEqual({
    ok: true,
    value: { id: "ev_1", text: "look into it", free: true, keepOpen: true },
  });
});

test("allow reads --always from anywhere on the line", () => {
  expect(allowArgs(["ev_1"])).toEqual({
    ok: true,
    value: { id: "ev_1", decision: "allow" },
  });
  expect(allowArgs(["--always", "ev_1"])).toEqual({
    ok: true,
    value: { id: "ev_1", decision: "allow", always: true },
  });
  expect(allowArgs(["ev_1", "ev_2"])).toEqual(usage("allow <event> [--always]"));
  expect(allowArgs([])).toEqual(usage("allow <event> [--always]"));
});

test("deny takes an optional reason", () => {
  expect(denyArgs(["ev_1"])).toEqual({
    ok: true,
    value: { id: "ev_1", decision: "deny" },
  });
  expect(denyArgs(["ev_1", "not", "now"])).toEqual({
    ok: true,
    value: { id: "ev_1", decision: "deny", reason: "not now" },
  });
  expect(denyArgs([])).toEqual(usage("deny <event> [reason]"));
});

test("keep takes exactly one event", () => {
  expect(keepArgs(["ev_1"])).toEqual({ ok: true, value: { id: "ev_1" } });
  expect(keepArgs([])).toEqual(usage("keep <event>"));
  expect(keepArgs(["ev_1", "ev_2"])).toEqual(usage("keep <event>"));
});

test("snooze reads a duration and refuses anything else", () => {
  expect(snoozeArgs(["ev_1", "2h"])).toEqual({
    ok: true,
    value: { id: "ev_1", forMs: 7_200_000 },
  });
  expect(snoozeArgs(["ev_1"])).toEqual(
    usage("snooze <event> <duration, like 30m or 2h>"),
  );
  expect(snoozeArgs(["ev_1", "soon"])).toEqual({
    ok: false,
    error: { message: 'not a duration: "soon" (use 30s, 5m, 2h or 1d)' },
  });
});

test("ask takes an event and a question", () => {
  expect(askArgs(["ev_1", "why", "not", "B?"])).toEqual({
    ok: true,
    value: { id: "ev_1", text: "why not B?" },
  });
  expect(askArgs(["ev_1", "--hand-back", "find", "out"])).toEqual({
    ok: true,
    value: { id: "ev_1", text: "find out", handBack: true },
  });
  expect(askArgs(["ev_1"])).toEqual(usage('ask <event> [--hand-back] "<question>"'));
});
