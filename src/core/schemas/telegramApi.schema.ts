import { z } from "zod";

/** What every Bot API call answers when it did not succeed: an error code with, on a
 * 429, how long to wait. */
export const TelegramApiErrorSchema = z.looseObject({
  ok: z.literal(false),
  error_code: z.number().int(),
  description: z.string().default(""),
  parameters: z.looseObject({ retry_after: z.number().optional() }).optional(),
});

export type TelegramApiError = z.infer<typeof TelegramApiErrorSchema>;

/** The answer to `sendMessage`: `ok` with the message that was sent. */
export const TelegramSentReplySchema = z.looseObject({
  ok: z.literal(true),
  result: z.looseObject({ message_id: z.number().int() }),
});

/** The answer to `getUpdates`: the updates as they came; the caller reads the parts it
 * needs. */
export const TelegramUpdatesReplySchema = z.looseObject({
  ok: z.literal(true),
  result: z.array(z.json()),
});

/** The one field of an update the gateway itself needs: where the next poll starts. */
export const TelegramUpdateIdSchema = z.looseObject({ update_id: z.number().int() });

/** The answer to a call whose result orch does not read (`answerCallbackQuery`). */
export const TelegramOkReplySchema = z.looseObject({ ok: z.literal(true) });

/** A JSON token file: an object whose string under the configured key is the token. */
export const TelegramTokenFileSchema = z.record(z.string(), z.json());
export const TelegramTokenValueSchema = z.string();
