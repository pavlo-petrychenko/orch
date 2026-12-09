import { expect, test } from "bun:test";

import { AppendService } from "@/modules/journal/index.ts";
import { configFrom, makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";

import { WakeAckUseCase } from "./wakeAck.useCase.ts";

test("acks through the journal with the caller's scope as the source", async () => {
  const { ctx, database } = makeJournalHarness(
    configFrom({}),
    {},
    { scope: "agent", terminalId: "t1" },
  );
  const appender = new AppendService(ctx);
  appender.append(
    {
      type: "OrchestratorRegistered",
      orchestratorId: "o1",
      name: "billing",
      terminalId: "t1",
    },
    "t",
  );
  appender.append(
    {
      type: "WakeRaised",
      orchestratorId: "o1",
      entity: "agent:a",
      entityVersion: 1,
      reason: "r",
      body: "",
    },
    "t",
  );

  const result = await new WakeAckUseCase(ctx).execute({ ids: ["wk-2", "wk-7"] });

  expect(result).toEqual({ ok: true, value: { acked: ["wk-2"], unknown: ["wk-7"] } });
  expect(
    database.query("SELECT source FROM events WHERE type = 'WakesAcked'", []),
  ).toEqual([{ source: "agent:wake_ack" }]);
});
