import { expect, test } from "bun:test";

import { ProjectionsRepository } from "@/modules/journal/index.ts";
import {
  AGENT_TERMINAL,
  makeSignalsHarness,
  ORCH_TERMINAL,
} from "@/testing/fixtures/signals.fixture.ts";

import { TerminalWatchService } from "./terminalWatch.service.ts";

test("a terminal gone at reconcile makes its agent lost and wakes the orchestrator", async () => {
  const harness = makeSignalsHarness();
  harness.herdrCore.setStatus(ORCH_TERMINAL, "done");
  const watch = new TerminalWatchService(harness.ctx);

  await watch.tick();
  await watch.tick();
  watch.stop();

  expect(harness.agentState()).toBe("lost");
  expect(harness.wakes()).toEqual(["lost | agent lane: lost: its terminal is gone"]);
  expect(watch.nextDueAt()).toBe(harness.clock.nowMs() + 30_000);
});

test("a pushed exit of the orchestrator's terminal pages Telegram once and clears its terminal", async () => {
  const harness = makeSignalsHarness();
  harness.herdrCore.setStatus(ORCH_TERMINAL, "done");
  harness.herdrCore.setStatus(AGENT_TERMINAL, "done");
  const watch = new TerminalWatchService(harness.ctx);
  await watch.tick();

  harness.herdrCore.emit({
    kind: "finished",
    terminalId: ORCH_TERMINAL,
    seq: 1,
    payload: {},
  });
  harness.herdrCore.emit({
    kind: "finished",
    terminalId: ORCH_TERMINAL,
    seq: 1,
    payload: {},
  });
  harness.herdrCore.emit({
    kind: "status",
    terminalId: AGENT_TERMINAL,
    seq: 1,
    payload: {},
  });

  const database = harness.ctx.gateways.openDatabase(harness.ctx.paths.db);
  const pages = database.query<{ payload: string }>(
    "SELECT payload FROM outbox WHERE channel = 'telegram'",
    [],
  );
  expect(pages).toHaveLength(1);
  expect(pages[0]?.payload).toContain("orchestrator_lost");
  expect(
    new ProjectionsRepository(harness.ctx).orchestratorByName("billing")?.terminalId,
  ).toBeNull();
  expect(harness.agentState()).toBe("working");
});

test("Herdr not answering marks nothing", async () => {
  const harness = makeSignalsHarness();
  const watch = new TerminalWatchService(harness.ctx);
  const down = {
    ...harness.ctx,
    gateways: {
      ...harness.ctx.gateways,
      herdrCore: {
        ...harness.herdrCore,
        terminalGet: () =>
          Promise.resolve({
            ok: false as const,
            error: { kind: "unreachable" as const, message: "down" },
          }),
      },
    },
  };

  await new TerminalWatchService(down).reconcile();
  watch.stop();

  expect(harness.agentState()).toBe("working");
});

const REMOVED_WAKE = "released | lane released: its terminal was removed";

async function lostAgent(harness: ReturnType<typeof makeSignalsHarness>) {
  harness.herdrCore.setStatus(ORCH_TERMINAL, "done");
  harness.herdrCore.setStatus(AGENT_TERMINAL, "done");
  const watch = new TerminalWatchService(harness.ctx);
  await watch.tick();
  harness.herdrCore.finish(AGENT_TERMINAL);
  await watch.reconcile();
  return watch;
}

test("a lost agent whose terminal Herdr no longer lists is released, and the orchestrator is told once", async () => {
  const harness = makeSignalsHarness();
  const watch = await lostAgent(harness);
  expect(harness.agentState()).toBe("lost");

  harness.herdrCore.remove(AGENT_TERMINAL);
  await watch.reconcile();
  await watch.reconcile();
  watch.stop();

  expect(harness.agentState()).toBe("released");
  expect(harness.wakes().filter((wake) => wake.startsWith("released"))).toEqual([
    REMOVED_WAKE,
  ]);
});

test("a lost agent whose terminal finished but is still listed stays lost, however often it is checked", async () => {
  const harness = makeSignalsHarness();
  const watch = await lostAgent(harness);

  await watch.reconcile();
  await watch.reconcile();
  watch.stop();

  expect(harness.agentState()).toBe("lost");
  expect(harness.wakes().some((wake) => wake.startsWith("released"))).toBe(false);
});

test("an agent that is not lost is lost first when its terminal is removed, and released at the next check", async () => {
  const harness = makeSignalsHarness();
  harness.herdrCore.setStatus(ORCH_TERMINAL, "done");
  harness.herdrCore.setStatus(AGENT_TERMINAL, "done");
  const watch = new TerminalWatchService(harness.ctx);
  await watch.tick();
  harness.herdrCore.remove(AGENT_TERMINAL);

  await watch.reconcile();
  const afterFirst = harness.agentState();
  await watch.reconcile();
  watch.stop();

  expect([afterFirst, harness.agentState()]).toEqual(["lost", "released"]);
});

test("Herdr's removed event for a lost agent releases it at once; a finished event does not", async () => {
  const harness = makeSignalsHarness();
  const watch = await lostAgent(harness);

  harness.herdrCore.emit({
    kind: "finished",
    terminalId: AGENT_TERMINAL,
    seq: 2,
    payload: {},
  });
  const afterFinished = harness.agentState();
  harness.herdrCore.emit({
    kind: "removed",
    terminalId: AGENT_TERMINAL,
    seq: 3,
    payload: {},
  });
  watch.stop();

  expect([afterFinished, harness.agentState()]).toEqual(["lost", "released"]);
  expect(harness.wakes().filter((wake) => wake.startsWith("released"))).toEqual([
    REMOVED_WAKE,
  ]);
});
