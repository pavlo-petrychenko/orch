import { z } from "zod";

import { CALLER_SCOPES, CLIENT_KINDS } from "@/core/constants/protocol.constants.ts";

/** The first call on every connection. The client says which protocol it speaks, what
 * it is, and in which scope it would like to call; the daemon ignores the scope and
 * derives it from who owns the terminal. */
export const HelloInputSchema = z.object({
  protocol: z.number().int(),
  client: z.enum(CLIENT_KINDS),
  scope: z.enum(CALLER_SCOPES),
  terminalId: z.string().min(1).nullable(),
  version: z.string(),
});

export const HelloOutputSchema = z.object({
  protocol: z.number().int(),
  daemonVersion: z.string(),
  pid: z.number().int(),
});

export type HelloInput = z.infer<typeof HelloInputSchema>;
export type HelloOutput = z.infer<typeof HelloOutputSchema>;
