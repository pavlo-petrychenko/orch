import { z } from "zod";

import { AGENT_STATES } from "@/modules/journal/constants/journal.constants.ts";

export const StatusInputSchema = z.strictObject({
  orchestrator: z.string().min(1).optional(),
});

const AgentStatusSchema = z.object({
  id: z.string(),
  name: z.string(),
  terminal: z.string(),
  state: z.enum(AGENT_STATES),
  since: z.number().int(),
  deadlineAt: z.number().int().nullable(),
  line: z.string(),
  personActive: z.boolean(),
  /** The prompt that opened the person window (while it is open): when it came and its
   * first characters. */
  personPrompt: z.object({ at: z.number().int(), text: z.string() }).nullable(),
  /** What the orchestrator recorded that this agent may do, in force now. */
  grants: z.array(
    z.object({
      what: z.string(),
      scope: z.string().nullable(),
      until: z.number().int().nullable(),
    }),
  ),
});

/** A lock someone holds or waits for, with who they are. */
const LockStatusSchema = z.object({
  name: z.string(),
  holder: z
    .object({ agent: z.string(), reason: z.string(), expiresAt: z.number().int() })
    .nullable(),
  queue: z.array(z.object({ agent: z.string(), reason: z.string() })),
});

const OrchestratorStatusSchema = z.object({
  id: z.string(),
  name: z.string(),
  terminal: z.string().nullable(),
  openWakes: z.array(z.object({ id: z.string(), reason: z.string(), body: z.string() })),
  agents: z.array(AgentStatusSchema),
  locks: z.array(LockStatusSchema),
});

export const StatusOutputSchema = z.object({
  now: z.number().int(),
  orchestrators: z.array(OrchestratorStatusSchema),
});

export type StatusInput = z.infer<typeof StatusInputSchema>;
export type StatusOutput = z.infer<typeof StatusOutputSchema>;
export type OrchestratorStatus = z.infer<typeof OrchestratorStatusSchema>;
