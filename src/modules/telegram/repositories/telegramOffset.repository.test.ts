import { expect, test } from "bun:test";

import { makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";

import { TelegramOffsetRepository } from "./telegramOffset.repository.ts";

test("there is no offset until one is saved, and saving again moves it", () => {
  const repository = new TelegramOffsetRepository(makeJournalHarness().ctx);

  expect(repository.get()).toBeNull();
  repository.set(41);
  repository.set(42);

  expect(repository.get()).toBe(42);
});

test("a saved value that is no number reads as no offset", () => {
  const { ctx, database } = makeJournalHarness();
  database.run("INSERT INTO meta (key, value) VALUES (?, ?)", ["telegram_offset", "x"]);

  expect(new TelegramOffsetRepository(ctx).get()).toBeNull();
});
