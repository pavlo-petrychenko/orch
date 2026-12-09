import { z } from "zod";

/** `agent` is an agent id or name; `orchestrator` narrows a name two of them share. */
export const ReleaseInputSchema = z.strictObject({
  agent: z.string().min(1),
  orchestrator: z.string().min(1).optional(),
});

export const ReleaseOutputSchema = z.object({
  agentId: z.string(),
  name: z.string(),
  terminal: z.string(),
});

export type ReleaseInput = z.infer<typeof ReleaseInputSchema>;
export type ReleaseOutput = z.infer<typeof ReleaseOutputSchema>;
