import { expect, test } from "bun:test";

import { TelegramUpdateSchema } from "@/modules/telegram/schemas/telegramUpdate.schema.ts";
import type {
  TelegramMessage,
  TelegramMessageKind,
} from "@/modules/telegram/types/telegram.typedefs.ts";

import {
  optionCallbackData,
  readTelegramReply,
  UNKNOWN_MESSAGE,
} from "./telegramReply.utils.ts";

const CHAT = "4242";

function known(
  messageId: number,
  kind: TelegramMessageKind,
  eventId: string | null,
  orchestratorId: string | null = null,
): TelegramMessage {
  return {
    messageId,
    kind,
    eventId,
    orchestratorId,
    html: "",
    detail: null,
    createdAt: 0,
  };
}

const SENT = new Map<number, TelegramMessage>([
  [3, known(3, "event", "ev-mxem21kz", "o1")],
  [4, known(4, "confirm", "ev-mxem21kz", "o1")],
  [5, known(5, "ask", "ev-mxem21kz", "o1")],
  [6, known(6, "system", null, "o1")],
  [7, known(7, "system", null, null)],
]);

const lookup = (messageId: number) => SENT.get(messageId) ?? null;

function reply(text: string, repliedTo: number | null, chat: number | string = 4242) {
  const message = { message_id: 9, chat: { id: chat }, text };
  return TelegramUpdateSchema.parse({
    update_id: 1,
    message:
      repliedTo === null
        ? message
        : { ...message, reply_to_message: { message_id: repliedTo } },
  });
}

function press(data: string, chat = 4242, messageId = 3) {
  return TelegramUpdateSchema.parse({
    update_id: 2,
    callback_query: {
      id: "cb1",
      data,
      message: { message_id: messageId, chat: { id: chat } },
    },
  });
}

const read = (update: ReturnType<typeof reply>) =>
  readTelegramReply(update, CHAT, lookup);

test("a reply to an event's message, a re-ping or a confirmation answers that event in their own words", () => {
  const expected = {
    kind: "answer" as const,
    eventId: "ev-mxem21kz",
    text: "ideally one number, investigate",
    free: true,
    keepOpen: false,
    callbackId: null,
    messageId: 9,
  };

  expect(read(reply("ideally one number, investigate", 3))).toEqual(expected);
  expect(read(reply("ideally one number, investigate", 4))).toEqual(expected);
});

test("a reply to a line of the Ask thread asks again, and never answers", () => {
  expect(read(reply("and the cost?", 5))).toEqual({
    kind: "ask",
    eventId: "ev-mxem21kz",
    text: "and the cost?",
    messageId: 9,
  });
});

test("a reply to a message about an orchestrator is words for that orchestrator", () => {
  expect(read(reply("restart it", 6))).toEqual({
    kind: "tell",
    orchestratorId: "o1",
    text: "restart it",
    messageId: 9,
  });
});

test("a reply to a summary names no event or orchestrator, so it is refused", () => {
  expect(read(reply("yes", 7))).toMatchObject({
    kind: "refuse",
    message: expect.stringContaining("summary"),
    messageId: 9,
  });
});

test("a reply to a message orch does not know, and words that reply to nothing, are refused", () => {
  const refusal = { kind: "refuse", message: UNKNOWN_MESSAGE, callbackId: null };

  expect(read(reply("yes", 99))).toMatchObject(refusal);
  expect(read(reply("yes", null))).toMatchObject(refusal);
  expect(UNKNOWN_MESSAGE).toBe("I can only take replies to orch messages");
});

test("a typed id at the start is no longer read: the reply is what names the event", () => {
  expect(read(reply("ev-other1 go ahead", 3))).toMatchObject({
    kind: "answer",
    eventId: "ev-mxem21kz",
    text: "ev-other1 go ahead",
  });
});

test("keep open: at the start of the words hands the event back, in any case", () => {
  expect(read(reply("Keep open: look at the second option", 3))).toEqual({
    kind: "answer",
    eventId: "ev-mxem21kz",
    text: "look at the second option",
    free: true,
    keepOpen: true,
    callbackId: null,
    messageId: 9,
  });
  expect(read(reply("keep open it is", 3))).toMatchObject({
    kind: "answer",
    text: "keep open it is",
    keepOpen: false,
  });
});

test("keep open: with no words after it is refused", () => {
  expect(read(reply("keep open:", 3))).toMatchObject({
    kind: "refuse",
    message: "write what the agent should do after keep open:",
  });
});

test("only the configured chat is heard", () => {
  expect(read(reply("yes", 3, 777))).toMatchObject({ kind: "ignore" });
  expect(read(reply("yes", 3, "4242"))).toMatchObject({ kind: "answer" });
});

test("an option button answers with the option key; a foreign or unknown button is not heard or refused", () => {
  expect(read(press(optionCallbackData("ev-abc123", "b")))).toEqual({
    kind: "answer",
    eventId: "ev-abc123",
    text: "b",
    free: false,
    keepOpen: false,
    callbackId: "cb1",
    messageId: 3,
  });
  expect(read(press("x:1"))).toMatchObject({ kind: "refuse", callbackId: "cb1" });
  expect(read(press(optionCallbackData("ev-abc123", "b"), 777))).toMatchObject({
    kind: "ignore",
  });
});

test("the Changes button only says to reply, and the keep-open button names its message", () => {
  expect(read(press(optionCallbackData("ev-abc123", "changes")))).toEqual({
    kind: "note",
    callbackId: "cb1",
    message: "Reply to this message with what to change",
  });
  expect(read(press("k", 4242, 4))).toEqual({
    kind: "keepOpen",
    callbackId: "cb1",
    messageId: 4,
  });
});

test("an option button's data stays under Telegram's 64 bytes", () => {
  const bytes = new TextEncoder().encode(optionCallbackData("ev-mxem21kz", "abc"));
  expect(bytes.length).toBeLessThan(64);
});

test("an update with no text is ignored", () => {
  expect(read(TelegramUpdateSchema.parse({ update_id: 3 }))).toMatchObject({
    kind: "ignore",
  });
  expect(read(reply("   ", 3))).toMatchObject({ kind: "ignore" });
});
