import { z } from "zod";

/** `by` is required: an expectation with no deadline is how a wait goes silent. */
export const ExpectInputSchema = z.strictObject({
  what: z.string().min(1),
  by: z.string().min(1),
});

export const ExpectOutputSchema = z.object({
  agent: z.string(),
  what: z.string(),
  by: z.number().int(),
});

export type ExpectInput = z.infer<typeof ExpectInputSchema>;
export type ExpectOutput = z.infer<typeof ExpectOutputSchema>;
