import {
  PLAN_REVIEW_CHECK,
  PLAN_REVIEW_SUBMIT,
} from "@/modules/gates/constants/gates.constants.ts";

/** The MCP tool name ends in the plan review tool's own name, whatever the server is
 * called (`mcp__agent-plan-review__plan_review_check`, or a plugin's prefix). */
export function isPlanReviewTool(toolName: string): boolean {
  return toolName.endsWith(PLAN_REVIEW_CHECK) || toolName.endsWith(PLAN_REVIEW_SUBMIT);
}

export function isPlanSubmit(toolName: string): boolean {
  return toolName.endsWith(PLAN_REVIEW_SUBMIT);
}
