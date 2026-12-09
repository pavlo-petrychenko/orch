import { describe, expect, test } from "bun:test";

import { AppendService } from "@/modules/journal/index.ts";
import { FAKE_PID, makeProcFake } from "@/testing/fakes/process.fake.ts";
import { configFrom, makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";

import { PowerService } from "./power.service.ts";

function setup() {
  const proc = makeProcFake();
  const harness = makeJournalHarness(configFrom({}), { proc });
  const appender = new AppendService(harness.ctx);
  appender.append(
    {
      type: "OrchestratorRegistered",
      orchestratorId: "o1",
      name: "billing",
      terminalId: null,
    },
    "t",
  );
  return { ...harness, proc, appender, power: new PowerService(harness.ctx) };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("PowerService", () => {
  test("caffeinate runs, tied to the daemon pid, exactly while a wake is unacked", async () => {
    const { power, proc, appender } = setup();

    expect(power.evaluate()).toBe(false);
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
    await power.tick();
    expect(power.evaluate()).toBe(true);
    expect(proc.children.map((child) => [child.command, ...child.args])).toEqual([
      ["caffeinate", "-i", "-w", String(FAKE_PID)],
    ]);

    appender.append({ type: "WakesAcked", wakeIds: ["wk-2"] }, "t");
    expect(power.evaluate()).toBe(false);
    expect(proc.children[0]?.killed).toBe(true);
    expect(power.nextDueAt()).toBeNull();
  });

  test("an active agent keeps the machine awake too; shutdown stops the child", () => {
    const { power, proc } = setup();

    expect(power.watch({ isActive: () => true }).evaluate()).toBe(true);
    power.shutdown();

    expect(proc.children[0]?.killed).toBe(true);
  });

  test("a child that exits on its own is started again on the next evaluate", async () => {
    const { power, proc } = setup();
    power.watch({ isActive: () => true }).evaluate();

    proc.children[0]?.exit(0);
    await flush();
    power.evaluate();

    expect(proc.children).toHaveLength(2);
  });

  test("a caffeinate that cannot start is logged, not fatal", () => {
    const { power, proc, logger } = setup();
    proc.failNextSpawn("not found");

    expect(power.watch({ isActive: () => true }).evaluate()).toBe(false);
    expect(logger.entries.at(-1)?.message).toBe(
      "power: could not start caffeinate: not found",
    );
  });
});
