import { expect, test } from "bun:test";

import {
  planForwardArgs,
  plansArgs,
  plansSyncArgs,
  renderPlanForward,
  renderPlans,
  renderPlansSync,
} from "./plans.formatter.ts";

const ROW = {
  eventId: "ev_1",
  state: "open" as const,
  title: "Ship it",
  version: 2,
  from: "billing / lane",
  reviewId: "r2",
  url: "http://localhost:4620/?review=r2",
  createdAt: 1_000_000,
  heldUntil: null,
};

test("golden: a plan waiting on the user is one line and its link", () => {
  expect(renderPlans({ now: 1_000_000 + 180_000, plans: [ROW] })).toEqual([
    "ev_1  v2  open  3m  billing / lane  Ship it",
    "  http://localhost:4620/?review=r2",
  ]);
});

test("golden: a plan the orchestrator holds shows for how much longer", () => {
  const held = { ...ROW, state: "snoozed" as const, heldUntil: 1_000_000 + 600_000 };

  expect(renderPlans({ now: 1_000_000 + 60_000, plans: [held] })[0]).toBe(
    "ev_1  v2  held by the orchestrator for 9m  1m  billing / lane  Ship it",
  );
});

test("no plans reads as a sentence", () => {
  expect(renderPlans({ now: 1, plans: [] })).toEqual(["no plan waits in plan review"]);
});

test("the list takes --orchestrator; a forward takes exactly one event", () => {
  expect(plansArgs([])).toEqual({ ok: true, value: {} });
  expect(plansArgs(["--orchestrator", "billing"])).toEqual({
    ok: true,
    value: { orchestrator: "billing" },
  });
  expect(planForwardArgs(["ev_1"])).toEqual({ ok: true, value: { id: "ev_1" } });
  expect(planForwardArgs([]).ok).toBe(false);
  expect(planForwardArgs(["a", "b"]).ok).toBe(false);
});

test("a forward result is one line", () => {
  expect(
    renderPlanForward({ id: "ev_1", state: "open", note: "sent to the user" }),
  ).toEqual(["ev_1 open: sent to the user"]);
});

const SYNC_ROW = {
  terminal: "t7b",
  planId: "p-0fc0e1",
  version: 5,
  reviewId: "r5",
  title: "The plan",
  status: "pending" as const,
  action: "open" as const,
  eventId: "ev_1",
};

test("golden: a sync lists each plan it changed", () => {
  expect(
    renderPlansSync({
      dryRun: false,
      terminals: 4,
      rows: [SYNC_ROW],
      ignored: [],
      problem: null,
    }),
  ).toEqual([
    "synced: 4 terminals asked, 1 plans",
    "opened ev_1  p-0fc0e1 v5 (pending) from t7b  The plan",
  ]);
});

test("golden: a dry run says it would, and a plan with no event yet has none to name", () => {
  expect(
    renderPlansSync({
      dryRun: true,
      terminals: 1,
      rows: [{ ...SYNC_ROW, eventId: null }],
      ignored: [],
      problem: null,
    }),
  ).toEqual([
    "dry run, nothing changed: 1 terminals asked, 1 plans",
    "would have opened (new event)  p-0fc0e1 v5 (pending) from t7b  The plan",
  ]);
});

test("golden: nothing to change, and a server that did not answer", () => {
  expect(
    renderPlansSync({
      dryRun: false,
      terminals: 2,
      rows: [],
      ignored: [],
      problem: null,
    }),
  ).toEqual(["synced: 2 terminals asked, nothing to change"]);
  expect(
    renderPlansSync({
      dryRun: false,
      terminals: 0,
      rows: [],
      ignored: [],
      problem: "plan review is not running",
    }),
  ).toEqual([
    "synced: 0 terminals asked, nothing to change",
    "stopped: plan review is not running",
  ]);
});

test("plans sync reads --dry-run and nothing else", () => {
  expect(plansSyncArgs([])).toEqual({ ok: true, value: {} });
  expect(plansSyncArgs(["--dry-run"])).toEqual({ ok: true, value: { dryRun: true } });
});

test("golden: a plan the sync ignores says why, and the event it would close", () => {
  const ignored = {
    terminal: "t7b",
    planId: "p-80a538",
    version: 1,
    reviewId: "r1",
    reason: "not the newest plan of t7b: p-0fc0e1 v5 was sent later",
    eventId: null,
  };

  expect(
    renderPlansSync({
      dryRun: true,
      terminals: 1,
      rows: [],
      ignored: [ignored, { ...ignored, planId: "p-309700", eventId: "ev_7" }],
      problem: null,
    }),
  ).toEqual([
    "dry run, nothing changed: 1 terminals asked, nothing to change, 2 ignored",
    "ignored  p-80a538 v1 from t7b: not the newest plan of t7b: p-0fc0e1 v5 was sent later",
    "ignored  p-309700 v1 from t7b: not the newest plan of t7b: p-0fc0e1 v5 was sent later",
    "  would have closed its event ev_7",
  ]);
});
