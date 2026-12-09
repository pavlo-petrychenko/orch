import { expect, test } from "bun:test";

import { isDecisionType, PlanLineSchema } from "./planLine.schema.ts";

const LINE = {
  type: "plan.submitted",
  reviewId: "r1",
  planId: "p-1",
  projectKey: "repo.p-1",
  version: 2,
  terminal: "t3w",
  cwd: "/x",
  title: "Ship it",
  ts: 1_700_000_000_000,
  url: "http://localhost:4620/?project=repo.p-1&version=2&review=r1",
};

test("a line the writer produces parses, and a field it adds later is dropped", () => {
  expect(PlanLineSchema.parse({ ...LINE, extra: 1 })).toEqual(LINE);
});

test("a line with no review id, or a version of zero, is refused", () => {
  expect(PlanLineSchema.safeParse({ ...LINE, reviewId: "" }).success).toBe(false);
  expect(PlanLineSchema.safeParse({ ...LINE, version: 0 }).success).toBe(false);
});

test("the terminal and the comment count are optional", () => {
  const { terminal: _terminal, ...rest } = LINE;

  expect(PlanLineSchema.safeParse(rest).success).toBe(true);
});

test("the three decisions are decisions; a submit and an ask are not", () => {
  expect(
    ["plan.approved", "plan.changes_requested", "plan.rejected"].every(isDecisionType),
  ).toBe(true);
  expect(isDecisionType("plan.submitted")).toBe(false);
  expect(isDecisionType("review.comment_asked")).toBe(false);
});
