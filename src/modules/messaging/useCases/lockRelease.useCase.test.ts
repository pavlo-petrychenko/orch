import { describe, expect, test } from "bun:test";

import {
  AGENT_TERMINAL,
  API_ID,
  API_TERMINAL,
  makeMessagingHarness,
  ORCH_ID,
} from "@/testing/fixtures/messaging.fixture.ts";

const PROD = { name: "prod", reason: "deploy", ttl: "30m" };

describe("giving a lock back", () => {
  test("the holder releases it; with nobody in line it is free", async () => {
    const harness = makeMessagingHarness();
    await harness.call("messaging.lock_acquire", PROD, AGENT_TERMINAL);

    const released = await harness.call(
      "messaging.lock_release",
      { name: "prod" },
      AGENT_TERMINAL,
    );

    expect(released).toMatchObject({
      ok: true,
      value: {
        status: "released",
        holder: null,
        message: 'lock "prod" released; it is free',
      },
    });
    expect(harness.locks.byName(ORCH_ID, "prod")?.holder).toBeNull();
  });

  test("it goes to the next in line, and the answer names who has it", async () => {
    const harness = makeMessagingHarness();
    await harness.call("messaging.lock_acquire", PROD, AGENT_TERMINAL);
    await harness.call("messaging.lock_acquire", PROD, API_TERMINAL);

    const released = await harness.call(
      "messaging.lock_release",
      { name: "prod" },
      AGENT_TERMINAL,
    );

    expect(released).toMatchObject({
      ok: true,
      value: {
        status: "released",
        holder: "api",
        message: expect.stringContaining("api has it"),
      },
    });
  });

  test("a waiter that no longer needs the lock leaves the line, and stops waiting", async () => {
    const harness = makeMessagingHarness();
    await harness.call("messaging.lock_acquire", PROD, AGENT_TERMINAL);
    await harness.call("messaging.lock_acquire", PROD, API_TERMINAL);
    expect(harness.agents.byId(API_ID)?.state).toBe("waiting_external");

    const left = await harness.call(
      "messaging.lock_release",
      { name: "prod" },
      API_TERMINAL,
    );

    expect(left).toMatchObject({
      ok: true,
      value: { status: "left_line", holder: "lane" },
    });
    expect(harness.locks.byName(ORCH_ID, "prod")?.queue).toEqual([]);
    expect(harness.agents.byId(API_ID)?.state).toBe("working");
    expect(harness.agents.byId(API_ID)?.expectation).toBeNull();
  });

  test("an agent waiting for another reason stays waiting when it leaves a line", async () => {
    const harness = makeMessagingHarness();
    await harness.call("messaging.lock_acquire", PROD, AGENT_TERMINAL);
    await harness.call("messaging.lock_acquire", PROD, API_TERMINAL);
    await harness.call("agents.expect", { what: "CI on #4", by: "20m" }, API_TERMINAL);

    await harness.call("messaging.lock_release", { name: "prod" }, API_TERMINAL);

    expect(harness.agents.byId(API_ID)).toMatchObject({
      state: "waiting_external",
      expectation: { what: "CI on #4" },
    });
  });
});

describe("what cannot be released", () => {
  test("a lock the caller neither holds nor waits for, and one that does not exist", async () => {
    const harness = makeMessagingHarness();
    await harness.call("messaging.lock_acquire", PROD, AGENT_TERMINAL);

    const notYours = await harness.call(
      "messaging.lock_release",
      { name: "prod" },
      API_TERMINAL,
    );
    const nothing = await harness.call(
      "messaging.lock_release",
      { name: "stage" },
      API_TERMINAL,
    );

    expect([notYours, nothing].map((r) => (r.ok ? "ok" : r.error.code))).toEqual([
      "conflict",
      "conflict",
    ]);
    expect(harness.locks.byName(ORCH_ID, "prod")?.holder?.agentName).toBe("lane");
  });

  test("a release twice is a refusal, not a second hand-over", async () => {
    const harness = makeMessagingHarness();
    await harness.call("messaging.lock_acquire", PROD, AGENT_TERMINAL);
    await harness.call("messaging.lock_release", { name: "prod" }, AGENT_TERMINAL);
    await harness.call("messaging.lock_acquire", PROD, API_TERMINAL);

    const again = await harness.call(
      "messaging.lock_release",
      { name: "prod" },
      AGENT_TERMINAL,
    );

    expect(again).toMatchObject({ ok: false, error: { code: "conflict" } });
    expect(harness.locks.byName(ORCH_ID, "prod")?.holder?.agentId).toBe(API_ID);
  });

  test("a person at a plain terminal has no lock to release", async () => {
    const harness = makeMessagingHarness();

    const person = await harness.call("messaging.lock_release", { name: "prod" }, null);

    expect(person).toMatchObject({ ok: false, error: { code: "forbidden" } });
  });
});
