import { expect, test } from "bun:test";

import { makeLoggerFake } from "@/testing/fakes/logger.fake.ts";
import {
  AGENT_ID,
  AGENT_TERMINAL,
  makeSignalsHarness,
} from "@/testing/fixtures/signals.fixture.ts";

test("release by name removes the labels and stops tracking: its hooks are ignored", async () => {
  const harness = makeSignalsHarness();
  harness.herdrCore.setStatus(AGENT_TERMINAL, "done");

  const released = await harness.call("agents.release", { agent: "lane" }, null);
  const stop = await harness.hook("Stop", {});

  expect(released).toEqual({
    ok: true,
    value: { agentId: AGENT_ID, name: "lane", terminal: AGENT_TERMINAL },
  });
  expect(harness.herdrCore.labelled.at(-1)?.labels).toEqual({
    "orch.owner": "",
    "orch.agent": "",
  });
  expect(stop).toBeNull();
  expect(harness.agentState()).toBe("released");
  expect(harness.wakes()).toEqual([]);
});

test("an unknown agent is not found; labels that cannot be removed are only a warning", async () => {
  const harness = makeSignalsHarness();
  const logger = makeLoggerFake();
  const ctx = { ...harness.ctx, gateways: { ...harness.ctx.gateways, logger } };
  const { ReleaseUseCase } = await import("./release.useCase.ts");

  const missing = await new ReleaseUseCase(ctx).execute({ agent: "ghost" });
  const byId = await new ReleaseUseCase(ctx).execute({
    agent: AGENT_ID,
    orchestrator: "billing",
  });

  expect(missing.ok ? "" : missing.error.code).toBe("not_found");
  expect(byId.ok).toBe(true);
  expect(logger.entries.map((entry) => entry.level)).toEqual(["warn"]);
});
