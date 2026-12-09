import { z } from "zod";

import { MAX_ASK_CHARS } from "@/modules/events/constants/events.constants.ts";

/** `handBack`: the question is work for the agent first, not the person's decision yet, so
 * the event leaves their queue until it is asked again. */
export const AskInputSchema = z.strictObject({
  id: z.string().min(1),
  text: z.string().min(1).max(MAX_ASK_CHARS),
  handBack: z.boolean().optional(),
});

export type AskInput = z.infer<typeof AskInputSchema>;
