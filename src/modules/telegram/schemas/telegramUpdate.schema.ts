import { z } from "zod";

const ChatSchema = z.looseObject({ id: z.union([z.number().int(), z.string()]) });

const MessageSchema = z.looseObject({
  message_id: z.number().int(),
  chat: ChatSchema,
  text: z.string().optional(),
  reply_to_message: z
    .looseObject({ message_id: z.number().int(), text: z.string().optional() })
    .optional(),
});

/** The part of a Bot API `getUpdates` entry a reply needs: a text message, maybe a reply
 * to one of orch's pings, or a press on an inline option button. */
export const TelegramUpdateSchema = z.looseObject({
  update_id: z.number().int(),
  message: MessageSchema.optional(),
  callback_query: z
    .looseObject({
      id: z.string(),
      data: z.string().optional(),
      message: MessageSchema.optional(),
    })
    .optional(),
});

export type TelegramUpdate = z.infer<typeof TelegramUpdateSchema>;
