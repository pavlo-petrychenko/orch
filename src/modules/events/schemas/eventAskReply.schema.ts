import { z } from "zod";

import { MAX_ASK_CHARS } from "@/modules/events/constants/events.constants.ts";

/** `working`: the caller takes the person's words as work, so the event leaves their queue
 * (handed back) until the caller asks them again with `orch_event_update`. */
export const EventAskReplyInputSchema = z.strictObject({
  id: z.string().min(1),
  text: z.string().min(1).max(MAX_ASK_CHARS),
  working: z.boolean().optional(),
});

export const EventAskReplyOutputSchema = z.object({
  id: z.string(),
  askId: z.string(),
  note: z.string(),
});

export type EventAskReplyInput = z.infer<typeof EventAskReplyInputSchema>;
export type EventAskReplyOutput = z.infer<typeof EventAskReplyOutputSchema>;
