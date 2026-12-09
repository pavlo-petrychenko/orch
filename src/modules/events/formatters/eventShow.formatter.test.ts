import { expect, test } from "bun:test";

import type { EventView } from "@/modules/events/schemas/eventView.schema.ts";

import {
  eventShowArgs,
  formatEventShow,
  renderEventShow,
} from "./eventShow.formatter.ts";

const NOW = 10_000_000;

const VIEW: EventView = {
  id: "ev_abc",
  kind: "question",
  priority: 1,
  state: "open",
  title: "Which database for the queue?",
  line: "The migration cannot start before this is decided.",
  blocks: [
    {
      type: "text",
      title: "Why it waits",
      text: "Two stores fit; they differ in joins.",
    },
    { type: "text", tone: "red", text: "Prod data is not touched." },
    { type: "bullets", items: ["read the schema", "ran both locally"] },
    { type: "image", imageId: "0123456789abcdef.png", caption: "data flow" },
    {
      type: "table",
      title: "Cost",
      cols: ["store", "ms"],
      rows: [
        ["postgres", "12"],
        ["mongo", "7"],
      ],
    },
    { type: "code", lang: "sh", text: "make migrate\nmake seed" },
    {
      type: "diff_summary",
      total: "+30 -4",
      files: [{ path: "api/a.ts", added: 30, removed: 4 }],
    },
    {
      type: "options",
      items: [
        { key: "A", label: "Postgres", detail: "keeps joins", rec: true },
        { key: "B", label: "Mongo", detail: "keeps flexibility" },
      ],
    },
    { type: "links", items: [{ kind: "pr", label: "PR 12", url: "https://x/12" }] },
    {
      type: "pr_stack",
      base: "master",
      prs: [{ number: 12, role: "api", ci: "green", review: "approved" }],
      note: "merge bottom-up",
    },
    {
      type: "timeline",
      steps: [{ at: "12:00", label: "started", status: "done", note: "branch cut" }],
    },
    {
      type: "compare",
      title: "Latency",
      rows: [
        { label: "a", value: 1, note: "warm" },
        { label: "b", value: 2 },
      ],
    },
  ],
  orchestrator: "main",
  agent: "lane1",
  createdAt: NOW - 12 * 60_000,
  updatedAt: NOW,
  touchedAt: NOW,
  pings: 0,
  snoozedUntil: null,
  staleRemoveAt: null,
  permission: null,
  answer: null,
  resolution: null,
  asks: [
    {
      id: "m1",
      from: "person",
      to: "agent",
      text: "why not C?",
      at: NOW,
      deliveredAt: NOW,
    },
  ],
  plan: null,
};

test("golden: every block type reads as text, with the ask thread and the way to answer", () => {
  expect(
    formatEventShow(VIEW, NOW, "/h/images", "answer with: orch answer ev_abc A|B|text"),
  ).toEqual([
    "ev_abc  P1  question  open  main / lane1  waiting 12m",
    "Which database for the queue?",
    "The migration cannot start before this is decided.",
    "",
    "Why it waits:",
    "Two stores fit; they differ in joins.",
    "",
    "! Prod data is not touched.",
    "",
    "- read the schema",
    "- ran both locally",
    "",
    "[image 0123456789abcdef.png] data flow",
    "",
    "Cost:",
    "  store     ms",
    "  postgres  12",
    "  mongo     7",
    "",
    "    make migrate",
    "    make seed",
    "",
    "+30 -4",
    "  api/a.ts +30 -4",
    "",
    "  A  Postgres (recommended) - keeps joins",
    "  B  Mongo - keeps flexibility",
    "",
    "  PR 12: https://x/12",
    "",
    "base master",
    "  #12 api  ci green  review approved",
    "merge bottom-up",
    "",
    "  12:00  started [done] - branch cut",
    "",
    "Latency:",
    "  a: 1 (warm)",
    "  b: 2",
    "",
    "images are in /h/images",
    "",
    "Ask thread:",
    "  person > agent: why not C?",
    "",
    "answer with: orch answer ev_abc A|B|text",
  ]);
});

test("an answered and finished event shows who answered, how it arrived and how it ended", () => {
  const view: EventView = {
    ...VIEW,
    state: "resolved",
    blocks: [{ type: "text", text: "pick" }],
    asks: [],
    agent: null,
    answer: {
      action: "option",
      option: "A",
      text: "go ahead",
      by: "person",
      at: NOW,
      deliveredAt: NOW,
      via: "wait",
    },
    resolution: { by: "agent", reason: "answer delivered (wait)", at: NOW },
  };

  expect(formatEventShow(view, NOW, "/h/images", "")).toEqual([
    "ev_abc  P1  question  resolved  main  waiting 12m",
    "Which database for the queue?",
    "The migration cannot start before this is decided.",
    "",
    "pick",
    "",
    "Answer (person): option A: go ahead - delivered by wait",
    "",
    "resolved by agent: answer delivered (wait)",
  ]);
});

test("an answer that has not arrived says so, and blocks that no longer parse show none", () => {
  const view: EventView = {
    ...VIEW,
    line: "",
    blocks: [{ type: "poem" }],
    asks: [],
    answer: {
      action: "text",
      option: null,
      text: "use C",
      by: "orchestrator",
      at: NOW,
      deliveredAt: null,
      via: null,
    },
  };

  expect(formatEventShow(view, NOW, "/h/images", "")).toEqual([
    "ev_abc  P1  question  open  main / lane1  waiting 12m",
    "Which database for the queue?",
    "",
    "Answer (orchestrator): text use C - not delivered yet",
  ]);
});

test("show takes exactly one event id", () => {
  expect(eventShowArgs(["ev_abc"])).toEqual({ ok: true, value: { id: "ev_abc" } });
  expect(eventShowArgs([]).ok).toBe(false);
  expect(eventShowArgs(["ev_abc", "ev_def"])).toEqual({
    ok: false,
    error: { message: "usage: orch show <event>" },
  });
});

test("the rendered event is the formatted one", () => {
  expect(
    renderEventShow({ now: NOW, imagesDir: "/h/images", hint: "h", event: VIEW }),
  ).toEqual(formatEventShow(VIEW, NOW, "/h/images", "h"));
});
