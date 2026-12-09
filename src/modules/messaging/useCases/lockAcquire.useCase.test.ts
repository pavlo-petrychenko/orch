import { describe, expect, test } from "bun:test";

import { configFrom } from "@/testing/fixtures/journal.fixture.ts";
import {
  AGENT_ID,
  AGENT_TERMINAL,
  API_ID,
  API_TERMINAL,
  makeMessagingHarness,
  ORCH_ID,
  WRITER_TERMINAL,
} from "@/testing/fixtures/messaging.fixture.ts";

const MINUTE = 60_000;
const PROD = (ttl = "30m", reason = "deploy the API") => ({ name: "prod", reason, ttl });

/** Lets the due timers run, as the daemon's loop does between calls. */
async function tick(harness: ReturnType<typeof makeMessagingHarness>): Promise<void> {
  await harness.call("orchestrators.status", {}, null);
}

describe("taking a free lock", () => {
  test("the first agent holds it at once, until its ttl", async () => {
    const harness = makeMessagingHarness();

    const result = await harness.call("messaging.lock_acquire", PROD(), AGENT_TERMINAL);

    expect(result).toMatchObject({
      ok: true,
      value: {
        name: "prod",
        status: "granted",
        holder: "lane",
        position: null,
        expiresAt: harness.clock.nowMs() + 30 * MINUTE,
      },
    });
    expect(harness.locks.byName(ORCH_ID, "prod")?.holder).toMatchObject({
      agentId: AGENT_ID,
      reason: "deploy the API",
      ttlMs: 30 * MINUTE,
    });
  });

  test("asking again while holding it changes nothing and says so", async () => {
    const harness = makeMessagingHarness();
    await harness.call("messaging.lock_acquire", PROD(), AGENT_TERMINAL);
    const before = harness.locks.byName(ORCH_ID, "prod");

    const again = await harness.call(
      "messaging.lock_acquire",
      PROD("2h"),
      AGENT_TERMINAL,
    );

    expect(again).toMatchObject({ ok: true, value: { status: "held", position: null } });
    expect(harness.locks.byName(ORCH_ID, "prod")).toEqual(before);
  });

  test("two orchestrators have their own lock of the same name", async () => {
    const harness = makeMessagingHarness();

    const mine = await harness.call("messaging.lock_acquire", PROD(), AGENT_TERMINAL);
    const theirs = await harness.call("messaging.lock_acquire", PROD(), WRITER_TERMINAL);

    expect(mine).toMatchObject({ ok: true, value: { status: "granted" } });
    expect(theirs).toMatchObject({
      ok: true,
      value: { status: "granted", holder: "writer" },
    });
  });
});

describe("the ttl is required and bounded", () => {
  test("a call with no ttl, or a garbled one, is refused", async () => {
    const harness = makeMessagingHarness();

    const none = await harness.call(
      "messaging.lock_acquire",
      { name: "prod", reason: "x" },
      AGENT_TERMINAL,
    );
    const garbled = await harness.call(
      "messaging.lock_acquire",
      PROD("soon"),
      AGENT_TERMINAL,
    );

    expect([none, garbled].map((r) => (r.ok ? "ok" : r.error.code))).toEqual([
      "invalid_input",
      "invalid_input",
    ]);
    expect(harness.locks.byName(ORCH_ID, "prod")).toBeNull();
  });

  test("more than locks.max_ttl_min (2h by default) is refused, and the refusal names the limit", async () => {
    const harness = makeMessagingHarness();

    const tooLong = await harness.call(
      "messaging.lock_acquire",
      PROD("3h"),
      AGENT_TERMINAL,
    );
    const limit = await harness.call(
      "messaging.lock_acquire",
      PROD("2h"),
      AGENT_TERMINAL,
    );

    expect(tooLong).toMatchObject({
      ok: false,
      error: { code: "invalid_input", message: expect.stringContaining("2h 0m") },
    });
    expect(limit).toMatchObject({ ok: true, value: { status: "granted" } });
  });

  test("the limit is the config's", async () => {
    const harness = makeMessagingHarness(configFrom({ locks: { max_ttl_min: 10 } }));

    const refused = await harness.call(
      "messaging.lock_acquire",
      PROD("11m"),
      AGENT_TERMINAL,
    );
    const allowed = await harness.call(
      "messaging.lock_acquire",
      PROD("10m"),
      AGENT_TERMINAL,
    );

    expect(refused.ok).toBe(false);
    expect(allowed.ok).toBe(true);
  });

  test("names are short labels", async () => {
    const harness = makeMessagingHarness();

    const bad = await harness.call(
      "messaging.lock_acquire",
      { name: "prod/db", reason: "x", ttl: "5m" },
      AGENT_TERMINAL,
    );

    expect(bad).toMatchObject({ ok: false, error: { code: "invalid_input" } });
  });

  test("only an agent orch supervises can take a lock", async () => {
    const harness = makeMessagingHarness();

    const person = await harness.call("messaging.lock_acquire", PROD(), null);

    expect(person).toMatchObject({ ok: false, error: { code: "forbidden" } });
  });
});

describe("a second agent waits in line", () => {
  test("it is told it is queued, and goes to waiting_external with a deadline past its turn", async () => {
    const harness = makeMessagingHarness();
    await harness.call("messaging.lock_acquire", PROD("30m"), AGENT_TERMINAL);
    const asked = harness.clock.nowMs();

    const second = await harness.call(
      "messaging.lock_acquire",
      PROD("10m"),
      API_TERMINAL,
    );

    expect(second).toMatchObject({
      ok: true,
      value: {
        status: "queued",
        holder: "lane",
        position: 1,
        message: expect.stringContaining("number 1 in line"),
      },
    });
    const api = harness.agents.byId(API_ID);
    expect(api?.state).toBe("waiting_external");
    expect(api?.expectation?.what).toBe('lock "prod"');
    expect(api?.deadlineAt).toBeGreaterThan(asked + 30 * MINUTE);
    expect(api?.deadlineAt).toBeLessThan(asked + 35 * MINUTE);
  });

  test("asking twice keeps one place in line", async () => {
    const harness = makeMessagingHarness();
    await harness.call("messaging.lock_acquire", PROD(), AGENT_TERMINAL);
    await harness.call("messaging.lock_acquire", PROD(), API_TERMINAL);

    const again = await harness.call("messaging.lock_acquire", PROD(), API_TERMINAL);

    expect(again).toMatchObject({ ok: true, value: { status: "queued", position: 1 } });
    expect(harness.locks.byName(ORCH_ID, "prod")?.queue).toHaveLength(1);
  });

  test("when the holder releases, the next is granted and woken: a message is typed to it", async () => {
    const harness = makeMessagingHarness();
    await harness.call("messaging.lock_acquire", PROD(), AGENT_TERMINAL);
    await harness.call(
      "messaging.lock_acquire",
      PROD("10m", "run the migration"),
      API_TERMINAL,
    );
    harness.atRest(API_TERMINAL);

    await harness.call("messaging.lock_release", { name: "prod" }, AGENT_TERMINAL);
    await harness.dispatch();

    const lock = harness.locks.byName(ORCH_ID, "prod");
    expect(lock?.holder).toMatchObject({ agentId: API_ID, ttlMs: 10 * MINUTE });
    expect(lock?.queue).toEqual([]);
    expect(harness.herdrCore.sent).toHaveLength(1);
    expect(harness.herdrCore.sent[0]).toMatchObject({ terminalId: API_TERMINAL });
    expect(harness.herdrCore.sent[0]?.text).toContain(
      'lock "prod" is yours now (run the migration)',
    );
    expect(harness.agents.byId(API_ID)?.state).toBe("working");
    expect(harness.wakes()).toEqual([]);
  });
});

describe("a lock that runs out is taken back", () => {
  test("the holder is told, and the next in line is granted and told", async () => {
    const harness = makeMessagingHarness();
    await harness.call("messaging.lock_acquire", PROD("30m"), AGENT_TERMINAL);
    await harness.call("messaging.lock_acquire", PROD("10m"), API_TERMINAL);
    harness.atRest(API_TERMINAL);
    harness.atRest(AGENT_TERMINAL);

    harness.clock.advanceMs(30 * MINUTE);
    await tick(harness);
    await harness.dispatch();

    expect(harness.locks.byName(ORCH_ID, "prod")?.holder?.agentId).toBe(API_ID);
    const toApi = harness.herdrCore.sent.find((sent) => sent.terminalId === API_TERMINAL);
    const toLane = harness.herdrCore.sent.find(
      (sent) => sent.terminalId === AGENT_TERMINAL,
    );
    expect(toApi?.text).toContain('lock "prod" is yours now');
    expect(toLane?.text).toBe(
      'orch: your lock "prod" ran out after 30m and was taken back. Stop using what it guards. If you still need it, ask again by calling orch_lock_acquire, or run in Bash: /opt/orch/bin/orch lock acquire prod --reason "<why>" --ttl 30m',
    );
  });

  test("with nobody in line the lock is free again, and can be taken", async () => {
    const harness = makeMessagingHarness();
    await harness.call("messaging.lock_acquire", PROD("30m"), AGENT_TERMINAL);
    harness.atRest(AGENT_TERMINAL);

    harness.clock.advanceMs(30 * MINUTE);
    await tick(harness);
    await harness.dispatch();
    const next = await harness.call("messaging.lock_acquire", PROD(), API_TERMINAL);

    expect(next).toMatchObject({ ok: true, value: { status: "granted", holder: "api" } });
    expect(harness.herdrCore.sent.map((sent) => sent.terminalId)).toEqual([
      AGENT_TERMINAL,
    ]);
  });

  test("a holder that released in time is not told anything when the old timer passes", async () => {
    const harness = makeMessagingHarness();
    await harness.call("messaging.lock_acquire", PROD("30m"), AGENT_TERMINAL);
    await harness.call("messaging.lock_release", { name: "prod" }, AGENT_TERMINAL);
    await harness.call("messaging.lock_acquire", PROD("2h"), API_TERMINAL);
    harness.atRest(AGENT_TERMINAL);

    harness.clock.advanceMs(31 * MINUTE);
    await tick(harness);
    await harness.dispatch();

    expect(harness.locks.byName(ORCH_ID, "prod")?.holder?.agentId).toBe(API_ID);
    expect(harness.herdrCore.sent).toEqual([]);
  });

  test("a queued agent whose turn never comes is not forgotten: the orchestrator is woken at its deadline", async () => {
    const harness = makeMessagingHarness();
    await harness.call("messaging.lock_acquire", PROD("2h"), AGENT_TERMINAL);
    await harness.call("messaging.lock_acquire", PROD("10m"), API_TERMINAL);
    const deadline = harness.agents.byId(API_ID)?.deadlineAt ?? 0;

    harness.clock.advanceMs(deadline - harness.clock.nowMs() - 1);
    await tick(harness);
    const before = harness.wakes();
    harness.clock.advanceMs(2);
    await tick(harness);

    expect(before).toEqual([]);
    expect(harness.wakes()).toHaveLength(1);
    expect(harness.wakes()[0]).toContain('"lock "prod"" expected by');
  });

  test("when the holder runs out just before the queued agent's deadline, the hand-over wins and nobody is woken", async () => {
    const harness = makeMessagingHarness();
    await harness.call("messaging.lock_acquire", PROD("30m"), AGENT_TERMINAL);
    await harness.call("messaging.lock_acquire", PROD("10m"), API_TERMINAL);
    harness.atRest(API_TERMINAL);

    harness.clock.advanceMs(30 * MINUTE);
    await tick(harness);
    await harness.dispatch();
    harness.clock.advanceMs(3 * MINUTE);
    await tick(harness);

    expect(harness.wakes()).toEqual([]);
    expect(harness.agents.byId(API_ID)?.state).toBe("working");
  });
});

describe("an agent that goes away gives up its locks and its places in line", () => {
  test("a closed holder passes the lock on", async () => {
    const harness = makeMessagingHarness();
    await harness.call("messaging.lock_acquire", PROD(), AGENT_TERMINAL);
    await harness.call("messaging.lock_acquire", PROD(), API_TERMINAL);

    await harness.call("agents.release", { agent: "lane" }, null);

    expect(harness.locks.byName(ORCH_ID, "prod")?.holder?.agentId).toBe(API_ID);
  });

  test("a released waiter leaves the line", async () => {
    const harness = makeMessagingHarness();
    await harness.call("messaging.lock_acquire", PROD(), AGENT_TERMINAL);
    await harness.call("messaging.lock_acquire", PROD(), API_TERMINAL);

    await harness.call("agents.release", { agent: "api" }, null);

    expect(harness.locks.byName(ORCH_ID, "prod")).toMatchObject({
      holder: { agentId: AGENT_ID },
      queue: [],
    });
  });
});
