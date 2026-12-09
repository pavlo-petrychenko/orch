import { z } from "zod";

import { MAX_ASK_CHARS } from "@/modules/events/constants/events.constants.ts";

/** `free`: the words are free text, never read as an option or an action word.
 * `keepOpen`: the answer is work for the agent; the event is handed back to it once
 * delivered, instead of resolved. */
export const AnswerInputSchema = z.strictObject({
  id: z.string().min(1),
  text: z.string().min(1).max(MAX_ASK_CHARS),
  free: z.boolean().optional(),
  keepOpen: z.boolean().optional(),
});

export type AnswerInput = z.infer<typeof AnswerInputSchema>;
