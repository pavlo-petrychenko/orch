import { afterEach, describe, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";

import type { JsonValue } from "@/core/types/json.typedefs.ts";
import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import { joinAbs } from "@/core/utils/paths.utils.ts";
import { createTempDir, type TempDir } from "@/testing/utils/tempDir.utils.ts";

import { type FetchLike, TelegramHttpAdapter } from "./telegramHttp.adapter.ts";

const TOKEN = "123456:SECRET-test-token";

let tempDir: TempDir | null = null;

afterEach(() => {
  tempDir?.remove();
  tempDir = null;
});

function tokenFile(contents: string): AbsPath {
  tempDir = createTempDir("orch-tg");
  const path = joinAbs(tempDir.path, "token");
  writeFileSync(path, contents);
  return path;
}

type Call = { url: string; body: string };

function fetchText(status: number, text: string, calls: Call[] = []): FetchLike {
  return (url, init) => {
    calls.push({ url, body: String(init.body) });
    return Promise.resolve(new Response(text, { status }));
  };
}

function fetchReplying(status: number, body: JsonValue, calls: Call[] = []): FetchLike {
  return fetchText(status, JSON.stringify(body), calls);
}

const NO_ENV = () => undefined;

describe("TelegramHttpAdapter.sendMessage", () => {
  test("posts HTML to sendMessage with the token from a plain file", async () => {
    const calls: Call[] = [];
    const adapter = new TelegramHttpAdapter(
      { env: null, file: tokenFile(`${TOKEN}\n`), key: null },
      NO_ENV,
      fetchReplying(200, { ok: true, result: { message_id: 77 } }, calls),
    );

    const sent = await adapter.sendMessage("400", "<b>hi</b>");

    expect(sent).toEqual({ ok: true, value: { messageId: 77 } });
    expect(calls[0]?.url).toBe(`https://api.telegram.org/bot${TOKEN}/sendMessage`);
    expect(JSON.parse(calls[0]?.body ?? "{}")).toMatchObject({
      chat_id: "400",
      text: "<b>hi</b>",
      parse_mode: "HTML",
    });
  });

  test("reads the token under a key of a JSON file, and an env variable wins over the file", async () => {
    const calls: Call[] = [];
    const reply = fetchReplying(200, { ok: true, result: { message_id: 1 } }, calls);
    const file = tokenFile(JSON.stringify({ telegramBotToken: TOKEN }));

    await new TelegramHttpAdapter(
      { env: null, file, key: "telegramBotToken" },
      NO_ENV,
      reply,
    ).sendMessage("1", "x");
    await new TelegramHttpAdapter(
      { env: "ORCH_TG", file, key: "telegramBotToken" },
      (name) => (name === "ORCH_TG" ? "999:ENV" : undefined),
      reply,
    ).sendMessage("1", "x");

    expect(calls.map((call) => call.url.split("/")[3])).toEqual([
      `bot${TOKEN}`,
      "bot999:ENV",
    ]);
  });

  test("a 429 is rate_limited with retry_after", async () => {
    const adapter = new TelegramHttpAdapter(
      { env: null, file: tokenFile(TOKEN), key: null },
      NO_ENV,
      fetchReplying(429, {
        ok: false,
        error_code: 429,
        description: "Too Many Requests: retry after 7",
        parameters: { retry_after: 7 },
      }),
    );

    const sent = await adapter.sendMessage("1", "x");

    expect(sent.ok ? null : sent.error).toMatchObject({
      kind: "rate_limited",
      retryAfterSeconds: 7,
    });
  });

  test("401 is unauthorized, another error code is rejected, bad JSON is network", async () => {
    const file = tokenFile(TOKEN);
    const send = (fetchImpl: FetchLike) =>
      new TelegramHttpAdapter(
        { env: null, file, key: null },
        NO_ENV,
        fetchImpl,
      ).sendMessage("1", "x");

    const unauthorized = await send(
      fetchReplying(401, { ok: false, error_code: 401, description: "Unauthorized" }),
    );
    const rejected = await send(
      fetchReplying(400, { ok: false, error_code: 400, description: "chat not found" }),
    );
    const garbled = await send(fetchText(502, "<html>bad gateway</html>"));
    const odd = await send(fetchReplying(200, { hello: "world" }));

    expect(unauthorized.ok ? null : unauthorized.error.kind).toBe("unauthorized");
    expect(rejected.ok ? null : rejected.error.message).toBe(
      "telegram 400: chat not found",
    );
    expect(garbled.ok ? null : garbled.error.kind).toBe("network");
    expect(odd.ok ? null : odd.error.kind).toBe("network");
  });

  test("a network failure never carries the token in its message", async () => {
    const adapter = new TelegramHttpAdapter(
      { env: null, file: tokenFile(TOKEN), key: null },
      NO_ENV,
      (url) => Promise.reject(new Error(`Unable to connect to ${url}`)),
    );

    const sent = await adapter.sendMessage("1", "x");

    expect(sent.ok ? null : sent.error.kind).toBe("network");
    expect(sent.ok ? "" : sent.error.message).not.toContain("SECRET");
    expect(sent.ok ? "" : sent.error.message).toContain("<token>");
  });

  test("no token source, an unreadable file or an empty key is not_configured", async () => {
    tempDir = createTempDir("orch-tg");
    const reply = fetchReplying(200, { ok: true, result: { message_id: 1 } });
    const cases = [
      new TelegramHttpAdapter({ env: "UNSET", file: null, key: null }, NO_ENV, reply),
      new TelegramHttpAdapter(
        { env: null, file: joinAbs(tempDir.path, "none"), key: null },
        NO_ENV,
        reply,
      ),
      new TelegramHttpAdapter(
        { env: null, file: tokenFile("{}"), key: "k" },
        NO_ENV,
        reply,
      ),
      new TelegramHttpAdapter(
        { env: null, file: tokenFile("not json"), key: "k" },
        NO_ENV,
        reply,
      ),
    ];

    const results = await Promise.all(
      cases.map((adapter) => adapter.sendMessage("1", "x")),
    );

    expect(results.map((sent) => (sent.ok ? null : sent.error.kind))).toEqual([
      "not_configured",
      "not_configured",
      "not_configured",
      "not_configured",
    ]);
  });
});

function adapterOver(fetchImpl: FetchLike): TelegramHttpAdapter {
  return new TelegramHttpAdapter(
    { env: null, file: tokenFile(TOKEN), key: null },
    NO_ENV,
    fetchImpl,
  );
}

describe("TelegramHttpAdapter buttons, polling and acknowledgements", () => {
  test("a keyboard goes as inline rows, a link button as a url, and none means no keyboard", async () => {
    const calls: Call[] = [];
    const adapter = adapterOver(
      fetchReplying(200, { ok: true, result: { message_id: 1 } }, calls),
    );
    await adapter.sendMessage("1", "x", {
      keyboard: [
        [{ text: "A. SQLite", callbackData: "a:ev-1:A" }],
        [
          { text: "Done", callbackData: "a:ev-1:done" },
          { text: "Open plan", url: "http://plan/1" },
        ],
      ],
    });
    await adapter.sendMessage("1", "x");
    expect(JSON.parse(calls[0]?.body ?? "{}").reply_markup).toEqual({
      inline_keyboard: [
        [{ text: "A. SQLite", callback_data: "a:ev-1:A" }],
        [
          { text: "Done", callback_data: "a:ev-1:done" },
          { text: "Open plan", url: "http://plan/1" },
        ],
      ],
    });
    expect(JSON.parse(calls[1]?.body ?? "{}")).not.toHaveProperty("reply_markup");
  });

  test("a reply goes with the id of the message it answers", async () => {
    const calls: Call[] = [];
    const adapter = adapterOver(
      fetchReplying(200, { ok: true, result: { message_id: 1 } }, calls),
    );
    await adapter.sendMessage("1", "x", { replyTo: 31 });
    await adapter.sendMessage("1", "x");
    expect(JSON.parse(calls[0]?.body ?? "{}").reply_parameters).toEqual({
      message_id: 31,
      allow_sending_without_reply: true,
    });
    expect(JSON.parse(calls[1]?.body ?? "{}")).not.toHaveProperty("reply_parameters");
  });

  test("editMessage replaces the text and the keyboard, and no keyboard removes the buttons", async () => {
    const calls: Call[] = [];
    const adapter = adapterOver(fetchReplying(200, { ok: true, result: true }, calls));
    const edited = await adapter.editMessage("1", 31, "<b>x</b>");
    await adapter.editMessage("1", 31, "y", [[{ text: "Go", callbackData: "k" }]]);
    expect(edited).toEqual({ ok: true, value: null });
    expect(calls[0]?.url).toBe(`https://api.telegram.org/bot${TOKEN}/editMessageText`);
    expect(JSON.parse(calls[0]?.body ?? "{}")).toEqual({
      chat_id: "1",
      message_id: 31,
      text: "<b>x</b>",
      parse_mode: "HTML",
      disable_web_page_preview: true,
      reply_markup: { inline_keyboard: [] },
    });
    expect(JSON.parse(calls[1]?.body ?? "{}").reply_markup).toEqual({
      inline_keyboard: [[{ text: "Go", callback_data: "k" }]],
    });
  });

  test("getUpdates asks for messages and button presses from the offset, and returns each update with its id", async () => {
    const calls: Call[] = [];
    const adapter = adapterOver(
      fetchReplying(
        200,
        {
          ok: true,
          result: [
            { update_id: 11, message: { text: "hi" } },
            { update_id: 12, callback_query: { id: "c" } },
            { no_id: true },
          ],
        },
        calls,
      ),
    );
    const polled = await adapter.getUpdates(11, 25, new AbortController().signal);
    const first = await adapter.getUpdates(null, 25, new AbortController().signal);
    expect(calls[0]?.url).toBe(`https://api.telegram.org/bot${TOKEN}/getUpdates`);
    expect(JSON.parse(calls[0]?.body ?? "{}")).toEqual({
      timeout: 25,
      allowed_updates: ["message", "callback_query"],
      offset: 11,
    });
    expect(JSON.parse(calls[1]?.body ?? "{}")).not.toHaveProperty("offset");
    expect(first.ok).toBe(true);
    expect(polled).toEqual({
      ok: true,
      value: [
        { updateId: 11, body: { update_id: 11, message: { text: "hi" } } },
        { updateId: 12, body: { update_id: 12, callback_query: { id: "c" } } },
      ],
    });
  });

  test("a poll that is aborted ends as a network error with no token in it", async () => {
    const controller = new AbortController();
    const adapter = adapterOver(
      (url, init) =>
        new Promise((_resolve, reject) => {
          const abort = () => reject(new Error(`aborted ${url}`));
          if (init.signal?.aborted === true) abort();
          init.signal?.addEventListener("abort", abort);
        }),
    );
    const pending = adapter.getUpdates(null, 25, controller.signal);
    controller.abort();
    const polled = await pending;
    expect(polled.ok ? null : polled.error.kind).toBe("network");
    expect(polled.ok ? "" : polled.error.message).not.toContain("SECRET");
  });

  test("a failure of getUpdates reads like one of sendMessage", async () => {
    const adapter = adapterOver(
      fetchReplying(409, {
        ok: false,
        error_code: 409,
        description: "Conflict: terminated by other getUpdates request",
      }),
    );
    const polled = await adapter.getUpdates(null, 25, new AbortController().signal);
    expect(polled.ok ? null : polled.error).toMatchObject({
      kind: "rejected",
      message: "telegram 409: Conflict: terminated by other getUpdates request",
    });
  });

  test("answerCallbackQuery sends the id and the toast, and ok is enough", async () => {
    const calls: Call[] = [];
    const adapter = adapterOver(fetchReplying(200, { ok: true, result: true }, calls));
    const answered = await adapter.answerCallbackQuery("cb1", "answered B");
    await adapter.answerCallbackQuery("cb2", null);
    expect(answered).toEqual({ ok: true, value: null });
    expect(calls[0]?.url).toBe(
      `https://api.telegram.org/bot${TOKEN}/answerCallbackQuery`,
    );
    expect(JSON.parse(calls[0]?.body ?? "{}")).toEqual({
      callback_query_id: "cb1",
      text: "answered B",
    });
    expect(JSON.parse(calls[1]?.body ?? "{}")).toEqual({ callback_query_id: "cb2" });
  });
});
