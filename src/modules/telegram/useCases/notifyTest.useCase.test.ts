import { expect, test } from "bun:test";

import { configFrom, makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";

import { NotifyTestUseCase } from "./notifyTest.useCase.ts";

test("sends the text escaped and reports the message id and chat", async () => {
  const { ctx, telegramHttp } = makeJournalHarness(
    configFrom({ telegram: { chat_id: 42 } }),
  );

  const result = await new NotifyTestUseCase(ctx).execute({ text: "a < b" });

  expect(result).toEqual({ ok: true, value: { messageId: 1, chatId: "42" } });
  expect(telegramHttp.messages).toEqual([{ chatId: "42", html: "a &lt; b" }]);
});

test("a failure says why, as unavailable for a network error", async () => {
  const { ctx, telegramHttp } = makeJournalHarness(
    configFrom({ telegram: { chat_id: 42 } }),
  );
  telegramHttp.failNext({ kind: "network", message: "offline", retryAfterSeconds: null });

  const network = await new NotifyTestUseCase(ctx).execute({ text: "x" });
  const noChat = await new NotifyTestUseCase(makeJournalHarness().ctx).execute({
    text: "x",
  });

  expect(network.ok ? null : network.error).toEqual({
    code: "unavailable",
    message: "telegram network: offline",
  });
  expect(noChat.ok ? "" : noChat.error.code).toBe("invalid_input");
});
