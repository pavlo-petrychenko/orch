import { expect, test } from "bun:test";

import {
  makeMessagingHarness,
  ORCH_ID,
  ORCH_TERMINAL,
} from "@/testing/fixtures/messaging.fixture.ts";

import { GrantsService } from "./grants.service.ts";

test("a grant in force is a view with the orchestrator's name, and a lapsed one is gone", async () => {
  const harness = makeMessagingHarness();
  await harness.call(
    "messaging.grant_record",
    { agent: "lane", what: "deploy to stage", until: "1h" },
    ORCH_TERMINAL,
  );
  const service = new GrantsService(harness.ctx);

  expect(service.inForce({ orchestratorId: ORCH_ID })).toMatchObject([
    { agent: "lane", orchestrator: "billing", what: "deploy to stage", scope: null },
  ]);
  harness.clock.advanceMs(3_600_000);
  expect(service.inForce({})).toEqual([]);
});
