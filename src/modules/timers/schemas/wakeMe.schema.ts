import { z } from "zod";

/** Exactly one of `in` (a duration: 90s, 10m, 2h) or `at` (an ISO 8601 time). The
 * orchestrator to wake defaults to the caller's own. */
export const WakeMeInputSchema = z
  .strictObject({
    in: z.string().min(1).optional(),
    at: z.string().min(1).optional(),
    reason: z.string().min(1),
    orchestrator: z.string().min(1).optional(),
  })
  .refine((input) => (input.in === undefined) !== (input.at === undefined), {
    message: "give exactly one of `in` or `at`",
  });

export const WakeMeOutputSchema = z.object({
  timerId: z.string(),
  dueAt: z.number().int(),
  inMs: z.number().int().nonnegative(),
  orchestrator: z.string().nullable(),
});

export type WakeMeInput = z.infer<typeof WakeMeInputSchema>;
export type WakeMeOutput = z.infer<typeof WakeMeOutputSchema>;
