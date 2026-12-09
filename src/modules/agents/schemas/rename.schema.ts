import { z } from "zod";

/** `target` is an agent id or name, or with `orchestrator` set an orchestrator's id or
 * name. */
export const RenameInputSchema = z.strictObject({
  target: z.string().min(1),
  name: z.string().trim().min(1),
  orchestrator: z.boolean().default(false),
});

export const RenameOutputSchema = z.object({
  kind: z.enum(["agent", "orchestrator"]),
  id: z.string(),
  name: z.string(),
  previous: z.string(),
});

export type RenameInput = z.infer<typeof RenameInputSchema>;
export type RenameOutput = z.infer<typeof RenameOutputSchema>;
