import { expect, test } from "bun:test";

import { formatAdminRebuild } from "./adminRebuild.formatter.ts";

test("the rebuild line names every count", () => {
  expect(
    formatAdminRebuild({
      events: 9,
      orchestrators: 1,
      wakes: 2,
      chains: 1,
      terminals: 3,
      agents: 2,
      queueEvents: 4,
    }),
  ).toEqual([
    "replayed 9 events: 1 orchestrators, 2 wakes, 1 ack chains, 3 terminals, 2 agents, 4 queue events",
  ]);
});
