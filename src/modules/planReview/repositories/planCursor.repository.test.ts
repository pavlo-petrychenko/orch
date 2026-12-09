import { expect, test } from "bun:test";

import { makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";

import { PlanCursorRepository } from "./planCursor.repository.ts";

function setup() {
  return new PlanCursorRepository(makeJournalHarness().ctx);
}

test("a log nobody read yet has no cursor", () => {
  expect(setup().get("/a/events.jsonl")).toBeNull();
});

test("a cursor reads back, and setting it again moves it", () => {
  const repository = setup();

  repository.set("/a/events.jsonl", { fileId: "1:2", offset: 40 });
  repository.set("/a/events.jsonl", { fileId: "1:2", offset: 90 });

  expect(repository.get("/a/events.jsonl")).toEqual({ fileId: "1:2", offset: 90 });
});

test("each log has its own cursor", () => {
  const repository = setup();

  repository.set("/a/events.jsonl", { fileId: "1:2", offset: 40 });
  repository.set("/b/events.jsonl", { fileId: "1:3", offset: 7 });

  expect(repository.get("/a/events.jsonl")?.offset).toBe(40);
  expect(repository.get("/b/events.jsonl")?.offset).toBe(7);
});
