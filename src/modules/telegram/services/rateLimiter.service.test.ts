import { expect, test } from "bun:test";

import { configFrom, makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";

import { RateLimiterService } from "./rateLimiter.service.ts";

test("1 per second and 20 per minute by default; a 429 blocks for retry_after", () => {
  const { ctx, clock } = makeJournalHarness(configFrom({}));
  const limiter = new RateLimiterService(ctx);

  limiter.recordSend();
  expect(limiter.waitMs()).toBe(1000);
  for (let index = 1; index < 20; index += 1) {
    clock.advanceMs(1000);
    limiter.recordSend();
  }
  clock.advanceMs(1000);
  expect(limiter.waitMs()).toBe(40_000);

  clock.advanceMs(60_000);
  expect(limiter.waitMs()).toBe(0);
  limiter.blockFor(30);
  limiter.blockFor(5);
  expect(limiter.waitMs()).toBe(30_000);
});
