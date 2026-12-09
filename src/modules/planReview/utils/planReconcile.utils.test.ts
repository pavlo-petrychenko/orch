import { describe, expect, test } from "bun:test";

import type { PlanReviewRecord } from "@/gateways/planReviewApi/planReviewApi.typedefs.ts";

import {
  decisionOf,
  newestPerPlan,
  newestSubmission,
  planIdOf,
  titleOf,
} from "./planReconcile.utils.ts";

function review(fields: Partial<PlanReviewRecord>): PlanReviewRecord {
  return {
    reviewId: "r",
    projectKey: "work-0a1b2c3d.p-0fc0e1",
    version: 1,
    status: "pending",
    terminal: "t1",
    cwd: "/work",
    createdAt: 1,
    url: "u",
    reason: null,
    ...fields,
  };
}

describe("planIdOf", () => {
  test("is the id after the dot of a plan key, and the whole key of an older worktree project", () => {
    expect(planIdOf("work-0a1b2c3d.p-0fc0e1")).toBe("p-0fc0e1");
    expect(planIdOf("work-0a1b2c3d")).toBe("work-0a1b2c3d");
    expect(planIdOf("work.p-nothex")).toBe("work.p-nothex");
  });
});

describe("newestPerPlan", () => {
  test("keeps the highest version of each plan, whatever order they come in or say", () => {
    const got = newestPerPlan([
      review({ reviewId: "a2", version: 2 }),
      review({ reviewId: "a5", version: 5 }),
      review({ reviewId: "a1", version: 1 }),
      review({ reviewId: "b1", projectKey: "work-0a1b2c3d.p-bbbbbb", version: 1 }),
      review({ reviewId: "legacy", projectKey: "work-0a1b2c3d", version: 3 }),
    ]);

    expect(got.map((r) => r.reviewId).toSorted()).toEqual(["a5", "b1", "legacy"]);
  });

  test("two reviews of one version: the later one", () => {
    const got = newestPerPlan([
      review({ reviewId: "early", createdAt: 1 }),
      review({ reviewId: "late", createdAt: 2 }),
    ]);

    expect(got.map((r) => r.reviewId)).toEqual(["late"]);
  });
});

describe("titleOf", () => {
  test("the root page title first, then the first heading, then the project key", () => {
    expect(titleOf({ rootTitle: " Root ", markdown: "# Other" }, "k")).toBe("Root");
    expect(
      titleOf({ rootTitle: null, markdown: "text\n### Head ###\n# Later" }, "k"),
    ).toBe("Head");
    expect(titleOf({ rootTitle: null, markdown: "no heading" }, "k")).toBe("k");
    expect(titleOf(null, "k")).toBe("k");
  });
});

describe("decisionOf", () => {
  test("approved is approved, a reject is changes requested, a deleted plan is rejected", () => {
    expect(decisionOf(review({ status: "approved" }))).toBe("approved");
    expect(decisionOf(review({ status: "rejected", reason: "Fix it." }))).toBe(
      "changes_requested",
    );
    expect(decisionOf(review({ status: "rejected" }))).toBe("changes_requested");
    expect(
      decisionOf(
        review({
          status: "rejected",
          reason: "This plan was deleted in the review UI — x",
        }),
      ),
    ).toBe("rejected");
  });
});

describe("newestSubmission", () => {
  test("is the review sent last, whatever plan or version, and null for none", () => {
    const reviews = [
      review({ reviewId: "a", projectKey: "w.p-aaaaaa", version: 9, createdAt: 10 }),
      review({ reviewId: "b", projectKey: "w.p-bbbbbb", version: 1, createdAt: 30 }),
      review({ reviewId: "c", projectKey: "w.p-aaaaaa", version: 2, createdAt: 20 }),
    ];

    expect(newestSubmission(reviews)?.reviewId).toBe("b");
    expect(newestSubmission([])).toBeNull();
  });
});
