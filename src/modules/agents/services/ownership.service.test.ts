import { expect, test } from "bun:test";

import { AppendService } from "@/modules/journal/index.ts";
import {
  AGENT_ID,
  AGENT_TERMINAL,
  makeSignalsHarness,
  ORCH_ID,
  ORCH_TERMINAL,
} from "@/testing/fixtures/signals.fixture.ts";

import { OwnershipService } from "./ownership.service.ts";

test("owners come from memory until invalidated; a released agent owns nothing", () => {
  const harness = makeSignalsHarness();
  const ownership = new OwnershipService(harness.ctx);

  const first = [
    ownership.ownerOf(ORCH_TERMINAL),
    ownership.ownerOf(AGENT_TERMINAL),
    ownership.ownerOf("t-x"),
  ];
  new AppendService(harness.ctx).append(
    { type: "AgentReleased", agentId: AGENT_ID },
    "test",
  );
  const cached = ownership.ownerOf(AGENT_TERMINAL);
  ownership.invalidate();

  expect(first).toEqual([
    { role: "orchestrator", orchestratorId: ORCH_ID },
    { role: "agent", agentId: AGENT_ID, orchestratorId: ORCH_ID },
    null,
  ]);
  expect(cached).not.toBeNull();
  expect(ownership.ownerOf(AGENT_TERMINAL)).toBeNull();
});
