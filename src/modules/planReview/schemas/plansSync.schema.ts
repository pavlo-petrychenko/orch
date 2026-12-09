import { z } from "zod";

export const PlansSyncInputSchema = z.strictObject({
  dryRun: z.boolean().optional(),
});

/** What the reconcile did (or, in a dry run, would do) to one plan:
 * `open` / `update` / `reopen` follow a version that waits for review, `resolve` closes
 * an event whose version was decided, `hold` puts the agent in `waiting_person`. */
export const PlansSyncActionSchema = z.enum([
  "open",
  "update",
  "reopen",
  "resolve",
  "hold",
]);

export const PlansSyncRowSchema = z.object({
  terminal: z.string(),
  planId: z.string(),
  version: z.number().int().positive(),
  reviewId: z.string(),
  title: z.string(),
  /** The newest version's status in plan review. */
  status: z.enum(["pending", "approved", "rejected"]),
  action: PlansSyncActionSchema,
  /** The queue event; null when a dry run would open one. */
  eventId: z.string().nullable(),
});

/** A plan that still says `pending` in plan review and that the reconcile did not follow,
 * with why. `eventId` is the event it closed (a dry run: would close) because it was
 * open for a plan that no longer waits; null when there was none. */
export const PlansSyncIgnoredSchema = z.object({
  terminal: z.string(),
  planId: z.string(),
  version: z.number().int().positive(),
  reviewId: z.string(),
  reason: z.string(),
  eventId: z.string().nullable(),
});

export const PlansSyncOutputSchema = z.object({
  dryRun: z.boolean(),
  /** How many terminals were asked. */
  terminals: z.number().int().nonnegative(),
  rows: z.array(PlansSyncRowSchema),
  ignored: z.array(PlansSyncIgnoredSchema),
  /** Why the reconcile stopped early: the plan review server did not answer. */
  problem: z.string().nullable(),
});

export type PlansSyncInput = z.infer<typeof PlansSyncInputSchema>;
export type PlansSyncAction = z.infer<typeof PlansSyncActionSchema>;
export type PlansSyncIgnored = z.infer<typeof PlansSyncIgnoredSchema>;
export type PlansSyncRow = z.infer<typeof PlansSyncRowSchema>;
export type PlansSyncOutput = z.infer<typeof PlansSyncOutputSchema>;
