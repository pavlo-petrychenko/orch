import { z } from "zod";

export const VersionInputSchema = z.strictObject({});

export const VersionOutputSchema = z.object({
  version: z.string(),
  protocol: z.number().int(),
});

export type VersionInput = z.infer<typeof VersionInputSchema>;
export type VersionOutput = z.infer<typeof VersionOutputSchema>;
