import { describe, expect, test } from "bun:test";

import type { QueueEvent } from "@/modules/journal/index.ts";

import {
  answerForms,
  answerHint,
  optionsOfEvent,
  parseAnswer,
  parseFreeAnswer,
} from "./answerParse.utils.ts";

const OPTIONS = {
  type: "options",
  items: [
    { key: "A", label: "Postgres", detail: "d", rec: true },
    { key: "B", label: "Mongo", detail: "d" },
  ],
};

function event(kind: QueueEvent["kind"], blocks: QueueEvent["blocks"] = []): QueueEvent {
  return {
    id: "ev_1",
    kind,
    priority: 2,
    title: "t",
    line: "",
    blocks: blocks.length === 0 ? [{ type: "text", text: "x" }] : blocks,
    orchestratorId: "o1",
    agentId: "a1",
    terminalId: null,
    createdBy: "agent",
    dedupeKey: null,
    permission: null,
    plan: null,
    state: "open",
    version: 1,
    snoozedUntil: null,
    staleAt: null,
    staleRemoveAt: null,
    answer: null,
    resolution: null,
    asks: [],
    pings: 0,
    lastPingAt: null,
    touchedAt: 0,
    createdAt: 0,
    updatedAt: 0,
  };
}

const QUESTION = event("question", [OPTIONS]);

describe("parseAnswer", () => {
  test.each([
    [QUESTION, ["b"], { action: "option", option: "B", text: null }],
    [
      QUESTION,
      ["A", "but", "keep", "joins"],
      { action: "option", option: "A", text: "but keep joins" },
    ],
    [QUESTION, ["use", "C"], { action: "text", option: null, text: "use C" }],
    [event("review"), ["approve"], { action: "approve", option: null, text: null }],
    [
      event("review"),
      ["Changes", "rename", "it"],
      { action: "changes", option: null, text: "rename it" },
    ],
    [event("manual_action"), ["done"], { action: "done", option: null, text: null }],
    [
      event("manual_action"),
      ["cannot", "no", "access"],
      { action: "cannot", option: null, text: "no access" },
    ],
    [event("general"), ["ok"], { action: "ok", option: null, text: null }],
    [event("go", [OPTIONS]), ["a"], { action: "option", option: "A", text: null }],
  ])("reads %# as its answer", (target, words, expected) => {
    expect(parseAnswer(target, words)).toEqual({ ok: true, value: expected });
  });

  test.each([
    [
      event("review"),
      ["changes"],
      "say what to change: orch answer <event> changes <text>",
    ],
    [
      event("permission"),
      ["yes"],
      "a permission is answered with orch allow or orch deny",
    ],
    [event("plan_review"), ["yes"], "a plan is answered in plan review, not here"],
    [
      event("go", [OPTIONS]),
      ["maybe"],
      '"maybe" is not an answer to a go event; answer with A, B',
    ],
    [
      event("manual_action"),
      [],
      '"" is not an answer to a manual_action event; answer with done, cannot',
    ],
    [
      QUESTION,
      [],
      '"" is not an answer to a question event; answer with A, B, free text',
    ],
  ])("refuses %# and says what is accepted", (target, words, message) => {
    expect(parseAnswer(target, words)).toEqual({ ok: false, error: message });
  });
});

describe("answerForms", () => {
  test("lists option keys, the kind's action words and free text for a question", () => {
    expect(answerForms(QUESTION)).toEqual(["A", "B", "free text"]);
    expect(answerForms(event("review"))).toEqual(["approve", "changes"]);
    expect(answerForms(event("fyi"))).toEqual([]);
  });
});

describe("parseFreeAnswer", () => {
  test("takes the words as text for every kind that takes an answer, an option key included", () => {
    for (const kind of [
      "question",
      "go",
      "review",
      "manual_action",
      "general",
    ] as const) {
      expect(parseFreeAnswer(event(kind, [OPTIONS]), " A first, then B ")).toEqual({
        ok: true,
        value: { action: "text", option: null, text: "A first, then B" },
      });
    }
  });

  test("refuses a permission, a plan and empty words", () => {
    expect(parseFreeAnswer(event("permission"), "no")).toEqual({
      ok: false,
      error:
        "a permission takes free text only as a reason to deny: orch deny <event> <reason>",
    });
    expect(parseFreeAnswer(event("plan_review"), "no").ok).toBe(false);
    expect(parseFreeAnswer(event("question"), "  ").ok).toBe(false);
  });
});

test("a handed-back event's hint says who works on it, and that it can still be answered", () => {
  expect(answerHint({ ...event("question", [OPTIONS]), state: "handed_back" })).toBe(
    "handed back: the agent works on it and asks again; answer anyway with: orch answer ev_1 A|B|free text",
  );
});

test("the options an event offers are its keys and labels; a permission or a plan offers none", () => {
  expect(optionsOfEvent(QUESTION)).toEqual([
    { key: "A", label: "Postgres", rec: true },
    { key: "B", label: "Mongo", rec: false },
  ]);
  expect(optionsOfEvent(event("question"))).toEqual([]);
  expect(optionsOfEvent(event("permission", [OPTIONS]))).toEqual([]);
  expect(optionsOfEvent(event("plan_review", [OPTIONS]))).toEqual([]);
});
