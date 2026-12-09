import { z } from "zod";

import {
  ORCHESTRATOR_MODELS,
  ORCHESTRATOR_NAME,
} from "@/modules/orchestrators/constants/orchestrators.constants.ts";

/** `workspace` is a configured workspace id, `other`, or the folder the orchestrator
 * works in; `scope` adds repos to the ones found directly under the workspace; `model` replaces the `--model` of
 * `orchestrators.extra_args` for this orchestrator, and without it the config decides. */
export const NewInputSchema = z.strictObject({
  name: z.string().regex(ORCHESTRATOR_NAME, "lower-case letters, digits and '-' only"),
  workspace: z.string().min(1),
  scope: z.array(z.string().min(1)).default([]),
  model: z.enum(ORCHESTRATOR_MODELS).optional(),
});

export const NewOutputSchema = z.object({
  orchestratorId: z.string(),
  name: z.string(),
  home: z.string(),
  workspace: z.string(),
  sessionId: z.string(),
  terminal: z.string().nullable(),
  argv: z.array(z.string()),
  started: z.boolean(),
  error: z.string().nullable(),
});

export type NewInput = z.infer<typeof NewInputSchema>;
export type NewOutput = z.infer<typeof NewOutputSchema>;
