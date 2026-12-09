import { z } from "zod";

import { EVENT_STATES } from "@/modules/journal/constants/journal.constants.ts";

export const PlanForwardInputSchema = z.strictObject({ id: z.string().min(1) });

export const PlanForwardOutputSchema = z.object({
  id: z.string(),
  state: z.enum(EVENT_STATES),
  note: z.string(),
});

export type PlanForwardInput = z.infer<typeof PlanForwardInputSchema>;
export type PlanForwardOutput = z.infer<typeof PlanForwardOutputSchema>;
