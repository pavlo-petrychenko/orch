import { z } from "zod";

export const AdoptInputSchema = z.strictObject({
  terminal: z.string().min(1),
  orchestrator: z.string().min(1),
  name: z.string().min(1).optional(),
});

export const AdoptOutputSchema = z.object({
  agentId: z.string(),
  name: z.string(),
  orchestrator: z.string(),
  terminal: z.string(),
  state: z.string(),
});

export type AdoptInput = z.infer<typeof AdoptInputSchema>;
export type AdoptOutput = z.infer<typeof AdoptOutputSchema>;
