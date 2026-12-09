import { z } from "zod";

/** `agent` is the agent's name or id. */
export const ResumeInputSchema = z.strictObject({
  agent: z.string().min(1),
  orchestrator: z.string().min(1).optional(),
});

export const ResumeOutputSchema = z.object({
  agentId: z.string(),
  name: z.string(),
  state: z.string(),
  terminal: z.string(),
});

export type ResumeInput = z.infer<typeof ResumeInputSchema>;
export type ResumeOutput = z.infer<typeof ResumeOutputSchema>;
