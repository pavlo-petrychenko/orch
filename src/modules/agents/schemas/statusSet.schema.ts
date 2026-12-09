import { z } from "zod";

import { DECLARATIONS } from "@/modules/journal/constants/journal.constants.ts";

/** How the agent's turn ends: `done`, `need_orchestrator`, or `background` (its own
 * subagents or shells still run) until a time, 30 min when not given. */
export const StatusSetInputSchema = z.strictObject({
  state: z.enum(DECLARATIONS),
  until: z.string().min(1).optional(),
  note: z.string(),
});

export const StatusSetOutputSchema = z.object({
  agent: z.string(),
  state: z.enum(DECLARATIONS),
  until: z.number().int().nullable(),
  note: z.string(),
  appliesAt: z.literal("turn end"),
});

export type StatusSetInput = z.infer<typeof StatusSetInputSchema>;
export type StatusSetOutput = z.infer<typeof StatusSetOutputSchema>;
