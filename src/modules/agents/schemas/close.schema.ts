import { z } from "zod";

/** `remove_worktree` is opt-in, and a worktree with uncommitted changes is kept
 * whatever it says. */
export const CloseInputSchema = z.strictObject({
  agent: z.string().min(1),
  remove_worktree: z.boolean().default(false),
  orchestrator: z.string().min(1).optional(),
});

export const CloseOutputSchema = z.object({
  agentId: z.string(),
  name: z.string(),
  archivePath: z.string().nullable(),
  worktree: z.string().nullable(),
  worktreeRemoved: z.boolean(),
  notes: z.array(z.string()),
});

export type CloseInput = z.infer<typeof CloseInputSchema>;
export type CloseOutput = z.infer<typeof CloseOutputSchema>;
