import { z } from "zod";

/** `brief` is the brief's markdown; from the CLI, `briefFile` names a file the daemon
 * reads instead. `orchestrator` is for a person; an orchestrator spawns for itself. */
export const SpawnInputSchema = z
  .strictObject({
    name: z
      .string()
      .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, "letters, digits, '.', '_' and '-' only"),
    repo: z.string().min(1),
    branch: z.string().min(1),
    base: z.string().min(1).optional(),
    brief: z.string().min(1).optional(),
    briefFile: z.string().min(1).optional(),
    services: z.string().optional(),
    orchestrator: z.string().min(1).optional(),
  })
  .refine((input) => (input.brief === undefined) !== (input.briefFile === undefined), {
    message: "give the brief as `brief` or as `briefFile`, exactly one",
  });

export const SpawnOutputSchema = z.object({
  agentId: z.string(),
  name: z.string(),
  orchestrator: z.string(),
  state: z.string(),
  worktree: z.string(),
  briefPath: z.string(),
});

export type SpawnInput = z.infer<typeof SpawnInputSchema>;
export type SpawnOutput = z.infer<typeof SpawnOutputSchema>;
