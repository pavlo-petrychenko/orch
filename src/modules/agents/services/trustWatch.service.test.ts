import { expect, test } from "bun:test";

import { type ClockFake, makeClockFake } from "@/testing/fakes/clock.fake.ts";
import { makeHerdrCoreFake } from "@/testing/fakes/herdrCore.fake.ts";
import { makeLoggerFake } from "@/testing/fakes/logger.fake.ts";
import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";

import { TrustWatchService } from "./trustWatch.service.ts";

function setup() {
  const clock = makeClockFake();
  const herdrCore = makeHerdrCoreFake();
  const logger = makeLoggerFake();
  const trust = new TrustWatchService(makeAppContext({ clock, herdrCore, logger }));
  return { clock, herdrCore, logger, trust };
}

/** Lets the watch run until it sleeps between two screen reads. */
async function untilAsleep(clock: ClockFake, turns = 50): Promise<void> {
  if (clock.sleeping() > 0 || turns === 0) return;
  await Promise.resolve();
  await untilAsleep(clock, turns - 1);
}

test("the dialog for the session's cwd inside a root is answered, then the watch ends", async () => {
  const { clock, herdrCore, trust } = setup();
  herdrCore.setStatus("t", "blocked");
  herdrCore.showTrust("t", "/ws/app-lane");

  trust.watch("t", ["/ws/app-lane"], ["/ws"]);
  await untilAsleep(clock);
  herdrCore.setStatus("t", "idle");
  clock.advanceMs(1000);
  await trust.settled();

  expect(herdrCore.trusted).toEqual([{ terminalId: "t", folder: "/ws/app-lane" }]);
});

test("the dialogs for the cwd and then each --add-dir are answered in turn", async () => {
  const { clock, herdrCore, trust } = setup();
  herdrCore.setStatus("t", "blocked");
  herdrCore.showTrust("t", "/ws");

  trust.watch("t", ["/ws", "/home/o/t1"], ["/ws", "/home/o"]);
  await untilAsleep(clock);
  herdrCore.showTrust("t", "/home/o/t1");
  clock.advanceMs(1000);
  await untilAsleep(clock);
  herdrCore.setStatus("t", "idle");
  clock.advanceMs(1000);
  await trust.settled();

  expect(herdrCore.trusted.map((entry) => entry.folder)).toEqual(["/ws", "/home/o/t1"]);
});

test("a folder outside every root, or one orch did not start with, is left for a person", async () => {
  const { herdrCore, trust, logger } = setup();
  herdrCore.setStatus("a", "blocked");
  herdrCore.showTrust("a", "/elsewhere");
  herdrCore.setStatus("b", "blocked");
  herdrCore.showTrust("b", "/ws/other");

  trust.watch("a", ["/elsewhere"], ["/ws"]);
  trust.watch("b", ["/ws/app"], ["/ws"]);
  await trust.settled();

  expect(herdrCore.trusted).toEqual([]);
  expect(logger.entries.filter((entry) => entry.level === "warn")).toHaveLength(2);
});

test("the watch waits for the dialog, and stops once the session is past it", async () => {
  const { clock, herdrCore, trust } = setup();
  herdrCore.setStatus("t", "working");
  trust.watch("t", ["/ws"], ["/ws"]);
  await trust.settled();
  expect(clock.sleeping()).toBe(0);

  herdrCore.setStatus("slow", "blocked");
  trust.watch("slow", ["/ws"], ["/ws"]);
  await untilAsleep(clock);
  herdrCore.showTrust("slow", "/ws");
  clock.advanceMs(1000);
  await untilAsleep(clock);
  herdrCore.setStatus("slow", "done");
  clock.advanceMs(1000);
  await trust.settled();
  expect(herdrCore.trusted).toEqual([{ terminalId: "slow", folder: "/ws" }]);
});

test("a gone terminal, the deadline or stop() ends the watch", async () => {
  const { clock, herdrCore, trust } = setup();
  trust.watch("missing", ["/ws"], ["/ws"]);
  await trust.settled();

  herdrCore.setStatus("late", "blocked");
  trust.watch("late", ["/ws"], ["/ws"]);
  await untilAsleep(clock);
  clock.advanceMs(31_000);
  await trust.settled();

  herdrCore.setStatus("t", "blocked");
  trust.watch("t", ["/ws"], ["/ws"]);
  trust.stop();
  await trust.settled();
  expect(herdrCore.trusted).toEqual([]);
});
