import { z } from "zod";

import { MAX_REASON_CHARS } from "@/modules/events/constants/events.constants.ts";

export const EventResolveInputSchema = z.strictObject({
  id: z.string().min(1),
  reason: z.string().min(1).max(MAX_REASON_CHARS).optional(),
});

export const EventResolveOutputSchema = z.object({
  id: z.string(),
  state: z.string(),
  by: z.string(),
  reason: z.string(),
});

export type EventResolveInput = z.infer<typeof EventResolveInputSchema>;
export type EventResolveOutput = z.infer<typeof EventResolveOutputSchema>;
