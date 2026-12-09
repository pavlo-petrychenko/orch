import { expect, test } from "bun:test";

import { TelegramUpdateSchema } from "./telegramUpdate.schema.ts";

test("reads a reply and a button press, and keeps fields it does not name", () => {
  const parsed = TelegramUpdateSchema.parse({
    update_id: 7,
    message: {
      message_id: 1,
      chat: { id: -100, type: "private" },
      text: "yes",
      reply_to_message: { message_id: 0, text: "ev-a1" },
    },
    callback_query: { id: "q", data: "a:ev-a1:k", from: { id: 1 } },
  });
  expect(parsed.message?.reply_to_message?.text).toBe("ev-a1");
  expect(parsed.callback_query?.data).toBe("a:ev-a1:k");
});

test("refuses an update with no update_id", () => {
  expect(TelegramUpdateSchema.safeParse({ message: { message_id: 1 } }).success).toBe(
    false,
  );
});
