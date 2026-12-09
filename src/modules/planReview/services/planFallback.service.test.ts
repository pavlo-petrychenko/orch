import { expect, test } from "bun:test";

import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";

import { PlanFallbackService } from "./planFallback.service.ts";

test("an agent is due fallback_s after its submit, and only then", () => {
  const fallback = new PlanFallbackService(makeAppContext());

  fallback.expect("a1", 1000);

  expect(fallback.nextDueAt()).toBe(11_000);
  expect(fallback.takeDue(10_999)).toEqual([]);
  expect(fallback.takeDue(11_000)).toEqual(["a1"]);
  expect(fallback.nextDueAt()).toBeNull();
});

test("a settled agent is never due", () => {
  const fallback = new PlanFallbackService(makeAppContext());
  fallback.expect("a1", 1000);

  fallback.settle("a1");

  expect(fallback.takeDue(99_999)).toEqual([]);
});

test("a second submit restarts the wait, and the earliest agent sets the due time", () => {
  const fallback = new PlanFallbackService(makeAppContext());
  fallback.expect("a1", 1000);
  fallback.expect("a2", 5000);
  fallback.expect("a1", 9000);

  expect(fallback.nextDueAt()).toBe(15_000);
  expect(fallback.takeDue(15_000)).toEqual(["a2"]);
  expect(fallback.takeDue(19_000)).toEqual(["a1"]);
});
