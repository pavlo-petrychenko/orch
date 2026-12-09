import { z } from "zod";

import { HOOK_EVENTS } from "@/core/constants/protocol.constants.ts";

import { JsonValueSchema } from "./json.schema.ts";

/** What `orch hook <event>` forwards to the daemon, and what it writes to the spool
 * folder when the daemon is down: Claude's hook JSON plus the terminal it came from. */
export const HookEnvelopeSchema = z.object({
  event: z.enum(HOOK_EVENTS),
  terminalId: z.string().min(1).nullable(),
  receivedAtMs: z.number().int().nonnegative(),
  payload: JsonValueSchema,
  /** Set when the daemon replays the event from the spool: the session it came from
   * is long past, so no gate answers it. */
  replayed: z.boolean().default(false),
});

export type HookEnvelope = z.infer<typeof HookEnvelopeSchema>;

/** What a hook handler answers: the JSON `orch hook` prints for Claude Code, or null
 * to print nothing (no decision). */
export const HookAnswerSchema = z.object({ claude: JsonValueSchema.nullable() });

export type HookAnswer = z.infer<typeof HookAnswerSchema>;

/** The part of the daemon's `hook.ingest` reply `orch hook` reads: the hook's answer,
 * or null when no hook handles the event. */
export const HookIngestReplySchema = z.looseObject({
  result: HookAnswerSchema.nullable(),
});
