import { z } from "zod";

export const AdminRebuildInputSchema = z.strictObject({});

export const AdminRebuildOutputSchema = z.object({
  events: z.number().int().nonnegative(),
  orchestrators: z.number().int().nonnegative(),
  wakes: z.number().int().nonnegative(),
  chains: z.number().int().nonnegative(),
  terminals: z.number().int().nonnegative(),
  agents: z.number().int().nonnegative(),
  queueEvents: z.number().int().nonnegative(),
});

export type AdminRebuildInput = z.infer<typeof AdminRebuildInputSchema>;
export type AdminRebuildOutput = z.infer<typeof AdminRebuildOutputSchema>;
