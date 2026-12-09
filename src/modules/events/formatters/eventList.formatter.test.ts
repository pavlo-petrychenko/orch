import { expect, test } from "bun:test";

import type { EventSummary } from "@/modules/events/schemas/eventView.schema.ts";

import {
  eventListArgs,
  formatEventList,
  renderEventList,
} from "./eventList.formatter.ts";

const NOW = 100_000_000;

function summary(overrides: Partial<EventSummary>): EventSummary {
  return {
    id: "ev_1",
    kind: "question",
    priority: 1,
    state: "open",
    title: "Which database?",
    from: "main / lane1",
    createdAt: NOW - 3_600_000,
    asks: 0,
    plan: null,
    ...overrides,
  };
}

test("golden: one line per event with priority, kind, state, age and who raised it", () => {
  expect(
    formatEventList(
      [
        summary({}),
        summary({
          id: "ev_2",
          kind: "go",
          priority: 2,
          state: "snoozed",
          asks: 1,
          from: "main",
        }),
        summary({ id: "ev_3", asks: 3, title: "t".repeat(80) }),
      ],
      NOW,
    ),
  ).toEqual([
    "ev_1  P1  question  open  1h 0m  main / lane1  Which database?",
    "ev_2  P2  go  snoozed  1h 0m  main  Which database?  (1 ask)",
    `ev_3  P1  question  open  1h 0m  main / lane1  ${"t".repeat(59)}…  (3 asks)`,
  ]);
});

test("an empty queue says so", () => {
  expect(formatEventList([], NOW)).toEqual(["nothing waits on the user"]);
});

test("queue reads --orchestrator and --all and nothing else", () => {
  expect(eventListArgs([])).toEqual({ ok: true, value: {} });
  expect(eventListArgs(["--orchestrator", "main", "--all"])).toEqual({
    ok: true,
    value: { orchestrator: "main", all: true },
  });
});

test("the rendered list counts ages from the output's own clock", () => {
  expect(renderEventList({ now: NOW, events: [summary({})] })).toEqual(
    formatEventList([summary({})], NOW),
  );
});
