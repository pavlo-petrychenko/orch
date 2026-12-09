import { z } from "zod";

import { EventSummarySchema } from "@/modules/events/schemas/eventView.schema.ts";

export const EventListInputSchema = z.strictObject({
  orchestrator: z.string().min(1).optional(),
  all: z.boolean().optional(),
});

export const EventListOutputSchema = z.object({
  now: z.number().int(),
  events: z.array(EventSummarySchema),
});

export type EventListInput = z.infer<typeof EventListInputSchema>;
export type EventListOutput = z.infer<typeof EventListOutputSchema>;
