import { z } from "zod";

import { MESSAGE_ROUTES } from "@/modules/journal/constants/journal.constants.ts";
import { MAX_MESSAGE_CHARS } from "@/modules/messaging/constants/messaging.constants.ts";

/** `to` is the name (or id) of an agent of the sender's orchestrator, or `orchestrator`. */
export const AgentMessageInputSchema = z.strictObject({
  to: z.string().min(1),
  text: z.string().min(1).max(MAX_MESSAGE_CHARS),
});

export const AgentMessageOutputSchema = z.object({
  id: z.string(),
  from: z.string(),
  to: z.string(),
  route: z.enum(MESSAGE_ROUTES),
  message: z.string(),
});

export type AgentMessageInput = z.infer<typeof AgentMessageInputSchema>;
export type AgentMessageOutput = z.infer<typeof AgentMessageOutputSchema>;
