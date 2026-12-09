import { z } from "zod";

export const ArchiveInputSchema = z.strictObject({ name: z.string().min(1) });

export const ArchiveOutputSchema = z.object({
  orchestratorId: z.string(),
  name: z.string(),
  terminal: z.string().nullable(),
});

export type ArchiveInput = z.infer<typeof ArchiveInputSchema>;
export type ArchiveOutput = z.infer<typeof ArchiveOutputSchema>;
