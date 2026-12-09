import { z } from "zod";

/** What happens to each live agent: `release` keeps its session and terminal and only
 * stops supervising it; `close` ends it as `agent_close` does. */
export const CLOSE_AGENT_MODES = ["release", "close"] as const;

export const CloseOrchestratorInputSchema = z.strictObject({
  name: z.string().min(1),
  agents: z.enum(CLOSE_AGENT_MODES).default("release"),
});

export const CloseOrchestratorOutputSchema = z.object({
  orchestratorId: z.string(),
  name: z.string(),
  /** True when it was closed before: nothing was done. */
  alreadyClosed: z.boolean(),
  agents: z.array(z.string()),
  transcript: z.string().nullable(),
  wakesAcked: z.number().int().nonnegative(),
  timersCancelled: z.number().int().nonnegative(),
  notes: z.array(z.string()),
});

export type CloseOrchestratorInput = z.infer<typeof CloseOrchestratorInputSchema>;
export type CloseOrchestratorOutput = z.infer<typeof CloseOrchestratorOutputSchema>;
