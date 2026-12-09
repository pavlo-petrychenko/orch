import { z } from "zod";

/** The terminal defaults to the caller's own (`HC_TERMINAL_ID`). */
export const RegisterInputSchema = z.strictObject({
  name: z.string().min(1).nullable().default(null),
  terminal: z.string().min(1).nullable().default(null),
});

export const RegisterOutputSchema = z.object({
  orchestratorId: z.string(),
  name: z.string(),
  terminal: z.string(),
  again: z.boolean(),
});

export type RegisterInput = z.infer<typeof RegisterInputSchema>;
export type RegisterOutput = z.infer<typeof RegisterOutputSchema>;
