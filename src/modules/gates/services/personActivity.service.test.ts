import { expect, test } from "bun:test";

import { makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";

import { PersonActivityService } from "./personActivity.service.ts";

test("a terminal is active for the configured window after the user types, and not before", () => {
  const { ctx, clock } = makeJournalHarness();
  const activity = new PersonActivityService(ctx);

  const before = activity.isActive("t1");
  activity.touch("t1", "test");
  const during = activity.isActive("t1");
  const other = activity.isActive("t2");
  clock.advanceMs(ctx.config.agents.personActiveMin * 60_000 - 1);
  const edge = activity.isActive("t1");
  clock.advanceMs(1);

  expect([before, during, other, edge, activity.isActive("t1")]).toEqual([
    false,
    true,
    false,
    true,
    false,
  ]);
});

test("a later touch restarts the window, and a new service instance still sees it", () => {
  const { ctx, clock } = makeJournalHarness();
  const window = ctx.config.agents.personActiveMin * 60_000;
  new PersonActivityService(ctx).touch("t1", "test");

  clock.advanceMs(window - 1);
  new PersonActivityService(ctx).touch("t1", "test");
  clock.advanceMs(window - 1);

  expect(new PersonActivityService(ctx).isActive("t1")).toBe(true);
});
