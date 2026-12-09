import { expect, test } from "bun:test";

import { formatNotifyTest, notifyTestArgs } from "./notifyTest.formatter.ts";

test("notify test sends --text, or a default line", () => {
  expect(notifyTestArgs(["--text", "hello"])).toEqual({
    ok: true,
    value: { text: "hello" },
  });
  expect(notifyTestArgs([])).toEqual({
    ok: true,
    value: { text: "orch: Telegram send works" },
  });
  expect(formatNotifyTest({ messageId: 7, chatId: "42" })).toEqual([
    "sent telegram message 7 to chat 42",
  ]);
});
