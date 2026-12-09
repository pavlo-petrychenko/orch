import { expect, test } from "bun:test";

import { isPlanReviewTool } from "./toolNames.utils.ts";

test("plan review tools are known by the end of their name", () => {
  expect(isPlanReviewTool("mcp__agent-plan-review__plan_review_submit")).toBe(true);
  expect(isPlanReviewTool("mcp__plugin_x__plan_review_check")).toBe(true);
  expect(isPlanReviewTool("Bash")).toBe(false);
});
