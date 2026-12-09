import { expect, test } from "bun:test";

import type { JsonRecord } from "@/core/types/json.typedefs.ts";
import type { QueueEvent } from "@/modules/journal/index.ts";

import { eventKeyboard } from "./eventKeyboard.utils.ts";

const OPTIONS: JsonRecord = {
  type: "options",
  items: [
    { key: "A", label: "SQLite", detail: "d", rec: true },
    { key: "B", label: "Postgres", detail: "d" },
  ],
};

function event(
  kind: QueueEvent["kind"],
  blocks: JsonRecord[] = [],
  plan: QueueEvent["plan"] = null,
): QueueEvent {
  return {
    id: "ev-1",
    kind,
    priority: 1,
    title: "t",
    line: "l",
    blocks,
    orchestratorId: "o1",
    agentId: null,
    terminalId: null,
    createdBy: "agent",
    dedupeKey: null,
    permission: null,
    plan,
    state: "open",
    version: 0,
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

function planAt(url: string): QueueEvent["plan"] {
  return {
    reviewId: "r",
    planId: "p",
    projectKey: "k",
    version: 1,
    url,
    status: "pending",
  };
}

test("a question or a go event has one row per option, mirroring the options list", () => {
  const expected = [
    [{ text: "A — SQLite", callbackData: "a:ev-1:A" }],
    [{ text: "B — Postgres", callbackData: "a:ev-1:B" }],
  ];

  expect(eventKeyboard(event("question", [OPTIONS]))).toEqual(expected);
  expect(eventKeyboard(event("go", [OPTIONS]))).toEqual(expected);
});

test("a manual action, a review and a general event have the actions of their kind in one row", () => {
  expect(eventKeyboard(event("manual_action"))).toEqual([
    [
      { text: "Done", callbackData: "a:ev-1:done" },
      { text: "Can't", callbackData: "a:ev-1:cannot" },
    ],
  ]);
  expect(eventKeyboard(event("review"))).toEqual([
    [
      { text: "Accept", callbackData: "a:ev-1:approve" },
      { text: "Changes", callbackData: "a:ev-1:changes" },
    ],
  ]);
  expect(eventKeyboard(event("general"))).toEqual([
    [{ text: "Got it", callbackData: "a:ev-1:ok" }],
  ]);
});

test("a plan has an Open plan link when its address is public, and none for the local machine", () => {
  expect(
    eventKeyboard(event("plan_review", [], planAt("https://plans.example.com/p/1"))),
  ).toEqual([[{ text: "Open plan", url: "https://plans.example.com/p/1" }]]);
  expect(
    eventKeyboard(event("plan_review", [], planAt("http://127.0.0.1:4455/p/1"))),
  ).toEqual([]);
  expect(eventKeyboard(event("plan_review", [], planAt("not a url")))).toEqual([]);
  expect(eventKeyboard(event("plan_review"))).toEqual([]);
});

test("a permission, a question with no options and an option whose data Telegram would refuse have no button", () => {
  const clumsy: JsonRecord = {
    type: "options",
    items: [
      { key: "A", label: "ok", detail: "d" },
      { key: "a:b", label: "colon", detail: "d" },
    ],
  };

  expect(eventKeyboard(event("permission", [OPTIONS]))).toEqual([]);
  expect(eventKeyboard(event("question"))).toEqual([]);
  expect(eventKeyboard(event("question", [clumsy]))).toEqual([
    [{ text: "A — ok", callbackData: "a:ev-1:A" }],
  ]);
});
