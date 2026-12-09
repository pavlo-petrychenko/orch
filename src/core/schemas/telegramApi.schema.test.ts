import { expect, test } from "bun:test";

import {
  TelegramApiErrorSchema,
  TelegramOkReplySchema,
  TelegramSentReplySchema,
  TelegramTokenFileSchema,
  TelegramTokenValueSchema,
  TelegramUpdateIdSchema,
  TelegramUpdatesReplySchema,
} from "./telegramApi.schema.ts";

test("a send reply is ok with a message id; a failure has an error code and an optional retry_after", () => {
  expect(
    TelegramSentReplySchema.parse({ ok: true, result: { message_id: 7, chat: {} } }),
  ).toMatchObject({
    result: { message_id: 7 },
  });
  expect(
    TelegramApiErrorSchema.parse({
      ok: false,
      error_code: 429,
      parameters: { retry_after: 3 },
    }),
  ).toMatchObject({ error_code: 429, description: "", parameters: { retry_after: 3 } });
  expect(TelegramSentReplySchema.safeParse({ ok: true }).success).toBe(false);
});

test("a getUpdates reply is a list of updates, each with the id that moves the offset", () => {
  const reply = TelegramUpdatesReplySchema.parse({
    ok: true,
    result: [{ update_id: 5, message: { text: "hi" } }],
  });
  expect(TelegramUpdateIdSchema.parse(reply.result[0]).update_id).toBe(5);
  expect(TelegramUpdatesReplySchema.safeParse({ ok: true, result: {} }).success).toBe(
    false,
  );
  expect(TelegramUpdateIdSchema.safeParse({ message: {} }).success).toBe(false);
});

test("an acknowledgement only has to say ok", () => {
  expect(TelegramOkReplySchema.safeParse({ ok: true, result: true }).success).toBe(true);
  expect(TelegramOkReplySchema.safeParse({ ok: false }).success).toBe(false);
});

test("a JSON token file is an object; the token is a string", () => {
  expect(TelegramTokenFileSchema.safeParse({ token: "x", other: 1 }).success).toBe(true);
  expect(TelegramTokenFileSchema.safeParse(["x"]).success).toBe(false);
  expect(TelegramTokenValueSchema.safeParse(5).success).toBe(false);
});
