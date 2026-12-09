import { expect, test } from "bun:test";

import { makeClockFake } from "@/testing/fakes/clock.fake.ts";
import { FAKE_PID, makeProcFake } from "@/testing/fakes/process.fake.ts";
import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";

import { PingUseCase } from "./ping.useCase.ts";

test("answers with this process's version, pid, uptime and start time", async () => {
  const proc = makeProcFake();
  proc.setUptimeMs(90_000);
  const clock = makeClockFake(1_000_000);
  const useCase = new PingUseCase(makeAppContext({ proc, clock }));

  const result = await useCase.execute({});

  expect(result).toEqual({
    ok: true,
    value: {
      pong: true,
      version: "0.1.0",
      protocol: 1,
      pid: FAKE_PID,
      uptimeMs: 90_000,
      startedAtMs: 910_000,
    },
  });
});

test("a clock behind the uptime never reports a negative start", async () => {
  const proc = makeProcFake();
  proc.setUptimeMs(5_000);
  const useCase = new PingUseCase(makeAppContext({ proc, clock: makeClockFake(1_000) }));

  const result = await useCase.execute({});

  expect(result.ok ? result.value.startedAtMs : -1).toBe(0);
});
