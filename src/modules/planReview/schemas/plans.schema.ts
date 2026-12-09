import { z } from "zod";

import { EVENT_STATES } from "@/modules/journal/constants/journal.constants.ts";

export const PlansInputSchema = z.strictObject({
  orchestrator: z.string().min(1).optional(),
});

export const PlanRowSchema = z.object({
  eventId: z.string(),
  state: z.enum(EVENT_STATES),
  title: z.string(),
  version: z.number().int().positive(),
  from: z.string(),
  reviewId: z.string(),
  url: z.string(),
  createdAt: z.number().int(),
  /** The orchestrator holds the plan back until it forwards it or its time is up. */
  heldUntil: z.number().int().nullable(),
});

export const PlansOutputSchema = z.object({
  now: z.number().int(),
  plans: z.array(PlanRowSchema),
});

export type PlansInput = z.infer<typeof PlansInputSchema>;
export type PlanRow = z.infer<typeof PlanRowSchema>;
export type PlansOutput = z.infer<typeof PlansOutputSchema>;
