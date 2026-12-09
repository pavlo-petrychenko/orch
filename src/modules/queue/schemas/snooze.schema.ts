import { z } from "zod";

export const SnoozeInputSchema = z.strictObject({
  id: z.string().min(1),
  forMs: z.number().int().positive(),
});

export type SnoozeInput = z.infer<typeof SnoozeInputSchema>;
