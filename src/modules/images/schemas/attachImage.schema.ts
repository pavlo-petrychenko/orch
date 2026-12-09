import { z } from "zod";

export const AttachImageInputSchema = z.strictObject({ path: z.string().min(1) });

export const AttachImageOutputSchema = z.object({
  id: z.string(),
  path: z.string(),
  bytes: z.number().int().positive(),
  note: z.string(),
});

export type AttachImageInput = z.infer<typeof AttachImageInputSchema>;
export type AttachImageOutput = z.infer<typeof AttachImageOutputSchema>;
