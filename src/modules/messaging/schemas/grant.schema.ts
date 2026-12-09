import { z } from "zod";

export const GrantRecordInputSchema = z.strictObject({
  agent: z.string().min(1),
  what: z.string().min(1).max(500),
  scope: z.string().min(1).max(500).optional(),
  until: z.string().min(1).optional(),
});

export const GrantViewSchema = z.object({
  id: z.string(),
  agent: z.string(),
  agentId: z.string(),
  orchestrator: z.string(),
  what: z.string(),
  scope: z.string().nullable(),
  until: z.number().int().nullable(),
  at: z.number().int(),
});

export const GrantRecordOutputSchema = z.object({ grant: GrantViewSchema });

export const GrantsListInputSchema = z.strictObject({
  agent: z.string().min(1).optional(),
});

export const GrantsListOutputSchema = z.object({
  now: z.number().int(),
  grants: z.array(GrantViewSchema),
});

export type GrantRecordInput = z.infer<typeof GrantRecordInputSchema>;
export type GrantRecordOutput = z.infer<typeof GrantRecordOutputSchema>;
export type GrantsListInput = z.infer<typeof GrantsListInputSchema>;
export type GrantsListOutput = z.infer<typeof GrantsListOutputSchema>;
export type GrantView = z.infer<typeof GrantViewSchema>;
