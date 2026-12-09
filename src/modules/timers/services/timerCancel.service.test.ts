import { expect, test } from "bun:test";

import { AppendService } from "@/modules/journal/index.ts";
import { makeJournalHarness, T0 } from "@/testing/fixtures/journal.fixture.ts";

import { TimerCancelService } from "./timerCancel.service.ts";
import { TimerFiringService } from "./timerFiring.service.ts";

test("a cancelled wake_me timer never fires, and one for another orchestrator still does", () => {
  const { ctx, clock } = makeJournalHarness();
  const appender = new AppendService(ctx);
  for (const [id, name] of [
    ["o1", "billing"],
    ["o2", "web"],
  ] as const) {
    appender.append(
      { type: "OrchestratorRegistered", orchestratorId: id, name, terminalId: null },
      "t",
    );
    appender.append(
      { type: "WakeMeRequested", orchestratorId: id, reason: "later", dueAt: T0 + 1000 },
      "t",
    );
  }

  expect(new TimerCancelService(ctx).forOrchestrator("o1")).toBe(1);
  clock.advanceMs(2000);
  const fired = new TimerFiringService(ctx).fireDue();

  expect(fired).toBe(1);
});
