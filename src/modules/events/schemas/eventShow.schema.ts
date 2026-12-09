import { z } from "zod";

import { EventViewSchema } from "@/modules/events/schemas/eventView.schema.ts";

export const EventShowInputSchema = z.strictObject({ id: z.string().min(1) });

export const EventShowOutputSchema = z.object({
  now: z.number().int(),
  imagesDir: z.string(),
  hint: z.string(),
  event: EventViewSchema,
});

export type EventShowInput = z.infer<typeof EventShowInputSchema>;
export type EventShowOutput = z.infer<typeof EventShowOutputSchema>;
