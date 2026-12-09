import { z } from "zod";

/** `from` is a released or closed agent, `to` a live one; each an id or a name. */
export const ReassignEventsInputSchema = z.strictObject({
  from: z.string().min(1),
  to: z.string().min(1),
});

export const ReassignEventsOutputSchema = z.object({
  from: z.string(),
  to: z.string(),
  moved: z.number().int().nonnegative(),
});

export type ReassignEventsInput = z.infer<typeof ReassignEventsInputSchema>;
export type ReassignEventsOutput = z.infer<typeof ReassignEventsOutputSchema>;
