import { z } from "zod";

import {
  AnswerViewSchema,
  AskViewSchema,
} from "@/modules/events/schemas/eventView.schema.ts";

export const WAIT_STATUSES = [
  "answered",
  "resolved",
  "expired",
  "ask",
  "message",
  "timeout",
  "handed_back",
] as const;

export const EventWaitInputSchema = z.strictObject({
  id: z.string().min(1),
  timeout: z.number().positive().optional(),
});

export const EventWaitOutputSchema = z.object({
  id: z.string(),
  status: z.enum(WAIT_STATUSES),
  state: z.string(),
  answer: AnswerViewSchema.nullable(),
  asks: z.array(AskViewSchema),
  message: z.string(),
});

export type EventWaitInput = z.infer<typeof EventWaitInputSchema>;
export type EventWaitOutput = z.infer<typeof EventWaitOutputSchema>;
