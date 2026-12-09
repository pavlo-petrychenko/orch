import { describe, expect, test } from "bun:test";

import { TelegramMessageRepository } from "@/modules/telegram/repositories/telegramMessage.repository.ts";
import { configFrom, makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";

import { TelegramService } from "./telegram.service.ts";

describe("TelegramService", () => {
  test("sends to the configured chat, and throttles the next send without waiting", async () => {
    const { ctx, telegramHttp } = makeJournalHarness(
      configFrom({ telegram: { chat_id: 42 } }),
    );
    const telegram = new TelegramService(ctx);

    const first = await telegram.send("<b>hi</b>");
    const second = await telegram.send("again");

    expect(first).toEqual({ ok: true, value: { messageId: 1 } });
    expect(second.ok ? "" : second.error.kind).toBe("throttled");
    expect(telegramHttp.messages).toEqual([{ chatId: "42", html: "<b>hi</b>" }]);
  });

  test("a 429 blocks sends until its retry_after has passed", async () => {
    const { ctx, clock, telegramHttp } = makeJournalHarness(
      configFrom({ telegram: { chat_id: 42 } }),
    );
    const telegram = new TelegramService(ctx);
    telegramHttp.failNext({
      kind: "rate_limited",
      message: "Too Many Requests",
      retryAfterSeconds: 30,
    });

    const limited = await telegram.send("x");
    clock.advanceMs(29_000);
    const early = await telegram.send("x");
    clock.advanceMs(1000);
    const after = await telegram.send("x");

    expect(limited.ok ? "" : limited.error.kind).toBe("rate_limited");
    expect(early).toEqual({
      ok: false,
      error: { kind: "throttled", message: "rate limit: wait 1000ms", waitMs: 1000 },
    });
    expect(after.ok).toBe(true);
  });

  test("a message sent about something is recorded under its Telegram id, as a reply when asked", async () => {
    const { ctx, telegramHttp } = makeJournalHarness(
      configFrom({ telegram: { chat_id: 42 } }),
    );
    const telegram = new TelegramService(ctx);

    const sent = await telegram.send("<b>hi</b>", {
      replyTo: 5,
      keyboard: [[{ text: "A", callbackData: "a:ev-1:A" }]],
      about: { kind: "event", eventId: "ev-1", orchestratorId: "o1" },
    });

    expect(sent).toEqual({ ok: true, value: { messageId: 1 } });
    expect(telegramHttp.messages[0]).toEqual({
      chatId: "42",
      html: "<b>hi</b>",
      replyTo: 5,
      keyboard: [[{ text: "A", callbackData: "a:ev-1:A" }]],
    });
    expect(new TelegramMessageRepository(ctx).byId(1)).toMatchObject({
      kind: "event",
      eventId: "ev-1",
      orchestratorId: "o1",
      html: "<b>hi</b>",
    });
  });

  test("a failed send records nothing, and an edit replaces the stored text", async () => {
    const { ctx, clock, telegramHttp } = makeJournalHarness(
      configFrom({ telegram: { chat_id: 42 } }),
    );
    const telegram = new TelegramService(ctx);
    const about = { kind: "event", eventId: "ev-1", orchestratorId: null } as const;
    telegramHttp.failNext({ kind: "network", message: "down", retryAfterSeconds: null });
    await telegram.send("lost", { about });
    clock.advanceMs(1000);
    const sent = await telegram.send("kept", { about });
    const messageId = sent.ok ? sent.value.messageId : -1;

    await telegram.edit(messageId, "kept<br>edited");

    expect(new TelegramMessageRepository(ctx).byId(messageId)?.html).toBe(
      "kept<br>edited",
    );
    expect(telegramHttp.edits).toEqual([
      { messageId, html: "kept<br>edited", keyboard: [] },
    ]);
  });

  test("with no chat id nothing is sent", async () => {
    const { ctx, telegramHttp } = makeJournalHarness();

    const sent = await new TelegramService(ctx).send("x");

    expect(sent.ok ? "" : sent.error.kind).toBe("no_chat");
    expect(telegramHttp.messages).toEqual([]);
  });
});
