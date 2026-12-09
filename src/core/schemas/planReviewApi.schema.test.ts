import { expect, test } from "bun:test";

import {
  PlanReviewApiReviewsSchema,
  PlanReviewApiVersionSchema,
  PlanReviewServerFileSchema,
} from "./planReviewApi.schema.ts";

test("server.json needs a port and ignores the pid", () => {
  expect(PlanReviewServerFileSchema.safeParse({ port: 4620, pid: 1 }).success).toBe(true);
  expect(PlanReviewServerFileSchema.safeParse({ pid: 1 }).success).toBe(false);
});

test("a review needs an id, a status plan review knows, a project and a version", () => {
  const review = {
    id: "r1",
    status: "pending",
    createdAt: "2026-12-07T15:37:34.536Z",
    projectKey: "k.p-aaaaaa",
    version: 1,
  };

  expect(PlanReviewApiReviewsSchema.safeParse([review]).success).toBe(true);
  expect(
    PlanReviewApiReviewsSchema.safeParse([{ ...review, status: "later" }]).success,
  ).toBe(false);
  expect(PlanReviewApiReviewsSchema.safeParse([{ ...review, version: 0 }]).success).toBe(
    false,
  );
});

test("a version has a manifest, a markdown, or neither", () => {
  expect(PlanReviewApiVersionSchema.safeParse({}).success).toBe(true);
  expect(PlanReviewApiVersionSchema.safeParse({ markdown: "# x" }).success).toBe(true);
  expect(
    PlanReviewApiVersionSchema.safeParse({ manifest: { root: "root", docs: "no" } })
      .success,
  ).toBe(false);
});
