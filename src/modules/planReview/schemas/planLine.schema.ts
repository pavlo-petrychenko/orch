import { z } from "zod";

/** One line of agent-plan-review's `events.jsonl`. Fields orch does not read are
 * dropped, so the writer may add fields without breaking the reader. */
export const PlanLineSchema = z.object({
  type: z.string().min(1),
  reviewId: z.string().min(1),
  planId: z.string().min(1),
  projectKey: z.string().min(1),
  version: z.number().int().positive(),
  terminal: z.string().min(1).optional(),
  cwd: z.string().optional(),
  title: z.string(),
  ts: z.number(),
  url: z.string(),
  commentCount: z.number().int().nonnegative().optional(),
});

export type PlanLine = z.infer<typeof PlanLineSchema>;

/** What a decision line says happened to the version. */
export const DECISIONS = {
  "plan.approved": "approved",
  "plan.changes_requested": "changes_requested",
  "plan.rejected": "rejected",
} as const;

export type DecisionType = keyof typeof DECISIONS;

export function isDecisionType(type: string): type is DecisionType {
  return type in DECISIONS;
}
