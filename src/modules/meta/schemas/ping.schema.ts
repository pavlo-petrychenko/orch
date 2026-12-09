import { z } from "zod";

export const PingInputSchema = z.strictObject({});

export const PingOutputSchema = z.object({
  pong: z.literal(true),
  version: z.string(),
  protocol: z.number().int(),
  pid: z.number().int(),
  uptimeMs: z.number().int().nonnegative(),
  startedAtMs: z.number().int().nonnegative(),
});

export type PingInput = z.infer<typeof PingInputSchema>;
export type PingOutput = z.infer<typeof PingOutputSchema>;
