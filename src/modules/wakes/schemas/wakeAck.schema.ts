import { z } from "zod";

export const WakeAckInputSchema = z.strictObject({
  ids: z.array(z.string().min(1)).min(1),
});

export const WakeAckOutputSchema = z.object({
  acked: z.array(z.string()),
  unknown: z.array(z.string()),
});

export type WakeAckInput = z.infer<typeof WakeAckInputSchema>;
export type WakeAckOutput = z.infer<typeof WakeAckOutputSchema>;
