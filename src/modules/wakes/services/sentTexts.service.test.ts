import { expect, test } from "bun:test";

import { makeClockFake } from "@/testing/fakes/clock.fake.ts";
import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";

import { SentTextsService } from "./sentTexts.service.ts";

test("a text counts as sent to its terminal for two minutes, whitespace aside", () => {
  const clock = makeClockFake(1000);
  const texts = new SentTextsService(makeAppContext({ clock }));

  texts.record("t1", "orch: 1 wake\nfor billing");

  expect(texts.wasSent("t1", "orch: 1 wake for billing ")).toBe(true);
  expect(texts.wasSent("t2", "orch: 1 wake for billing")).toBe(false);
  clock.advanceMs(120_001);
  expect(texts.wasSent("t1", "orch: 1 wake for billing")).toBe(false);
});
