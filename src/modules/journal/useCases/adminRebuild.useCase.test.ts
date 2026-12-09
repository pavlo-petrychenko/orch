import { expect, test } from "bun:test";

import { makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";

import { AdminRebuildUseCase } from "./adminRebuild.useCase.ts";

test("rebuilding an empty log reports zeros and logs the replay", async () => {
  const { ctx, logger } = makeJournalHarness();

  const result = await new AdminRebuildUseCase(ctx).execute({});

  expect(result).toEqual({
    ok: true,
    value: {
      events: 0,
      orchestrators: 0,
      wakes: 0,
      chains: 0,
      terminals: 0,
      agents: 0,
      queueEvents: 0,
    },
  });
  expect(logger.entries.at(-1)?.message).toBe("rebuilt projections from 0 events");
});
