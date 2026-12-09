import { expect, test } from "bun:test";

import type { TelegramMessage } from "@/modules/telegram/types/telegram.typedefs.ts";
import { makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";

import { TelegramMessageRepository } from "./telegramMessage.repository.ts";

const DAY_MS = 86_400_000;

function message(
  messageId: number,
  overrides: Partial<TelegramMessage> = {},
): TelegramMessage {
  return {
    messageId,
    kind: "event",
    eventId: "ev-1",
    orchestratorId: "o1",
    html: "<b>x</b>",
    detail: null,
    createdAt: 1000,
    ...overrides,
  };
}

test("a message id maps back to what it was about", () => {
  const repository = new TelegramMessageRepository(makeJournalHarness().ctx);

  repository.record(message(7));
  repository.record(
    message(8, { kind: "system", eventId: null, detail: "the words", html: "s" }),
  );

  expect(repository.byId(7)).toEqual(message(7));
  expect(repository.byId(8)).toEqual(
    message(8, { kind: "system", eventId: null, detail: "the words", html: "s" }),
  );
  expect(repository.byId(9)).toBeNull();
});

test("the newest message of an event of a kind, and whether the event was ever sent", () => {
  const repository = new TelegramMessageRepository(makeJournalHarness().ctx);
  repository.record(message(1));
  repository.record(message(2, { kind: "confirm" }));
  repository.record(message(3));
  repository.record(message(4, { eventId: "ev-2" }));

  expect(repository.latestOfEvent("ev-1", "event")?.messageId).toBe(3);
  expect(repository.latestOfEvent("ev-1", "confirm")?.messageId).toBe(2);
  expect(repository.latestOfEvent("ev-1", "ask")).toBeNull();
  expect(repository.hasEvent("ev-2")).toBe(true);
  expect(repository.hasEvent("ev-9")).toBe(false);
});

test("a confirmation alone does not make the event one that was sent", () => {
  const repository = new TelegramMessageRepository(makeJournalHarness().ctx);
  repository.record(message(2, { kind: "confirm" }));

  expect(repository.hasEvent("ev-1")).toBe(false);
});

test("the html is replaced on an edit, and old rows are dropped as new ones come", () => {
  const repository = new TelegramMessageRepository(makeJournalHarness().ctx);
  repository.record(message(1, { createdAt: 0 }));

  repository.setHtml(1, "edited");
  expect(repository.byId(1)?.html).toBe("edited");

  repository.record(message(2, { createdAt: 40 * DAY_MS }));
  expect(repository.byId(1)).toBeNull();
  expect(repository.byId(2)).not.toBeNull();
});
