import { expect, test } from "bun:test";

import { configFrom } from "@/testing/fixtures/journal.fixture.ts";
import { makeMessagingHarness } from "@/testing/fixtures/messaging.fixture.ts";

import { LocksService } from "./locks.service.ts";

test("the longest ttl is the configured limit, in milliseconds", () => {
  expect(new LocksService(makeMessagingHarness().ctx).maxTtlMs()).toBe(120 * 60_000);
  expect(
    new LocksService(
      makeMessagingHarness(configFrom({ locks: { max_ttl_min: 5 } })).ctx,
    ).maxTtlMs(),
  ).toBe(5 * 60_000);
});
