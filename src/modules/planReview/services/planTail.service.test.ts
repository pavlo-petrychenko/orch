import { describe, expect, test } from "bun:test";

import { PlanTailService } from "@/modules/planReview/index.ts";
import { makeLoggerFake } from "@/testing/fakes/logger.fake.ts";
import { makePlanEventLogFake } from "@/testing/fakes/planEventLog.fake.ts";
import { configFrom } from "@/testing/fixtures/journal.fixture.ts";
import { PLAN_LOG, makePlansHarness } from "@/testing/fixtures/plans.fixture.ts";
import { makeSignalsHarness } from "@/testing/fixtures/signals.fixture.ts";

function line(planId: string, reviewId: string): string {
  return `${JSON.stringify({ type: "plan.submitted", reviewId, planId, projectKey: "k", version: 1, terminal: "t-agent", title: planId, ts: 1, url: "u" })}\n`;
}

describe("what the tail reads", () => {
  test("lines written before the first read are history: the tail starts at the end", async () => {
    const log = makePlanEventLogFake();
    const signals = makeSignalsHarness(configFrom({}), { planEventLog: log });
    log.append(
      PLAN_LOG,
      `${JSON.stringify({ type: "plan.submitted", reviewId: "r0", planId: "p-old", projectKey: "k", version: 1, terminal: "t-agent", title: "Old", ts: 1, url: "u" })}\n`,
    );
    const tail = new PlanTailService(signals.ctx);

    await tail.poll();

    expect(signals.wakes()).toEqual([]);
    expect(
      signals.database.query("SELECT 1 FROM queue_events WHERE kind = 'plan_review'", []),
    ).toEqual([]);
  });

  test("a line that is not complete yet waits for its newline", async () => {
    const h = await makePlansHarness();
    const whole = JSON.stringify({
      type: "plan.submitted",
      reviewId: "r1",
      planId: "p-aaaaaa",
      projectKey: "k",
      version: 1,
      terminal: "t-agent",
      title: "Ship it",
      ts: 1,
      url: "u",
    });

    h.log.append(PLAN_LOG, whole.slice(0, 40));
    await h.poll();
    const early = h.open();
    h.log.append(PLAN_LOG, `${whole.slice(40)}\n`);
    await h.poll();

    expect(early).toEqual([]);
    expect(h.open()).toHaveLength(1);
  });

  test("a line that is not JSON, or not a plan event, is skipped and the next one still runs", async () => {
    const h = await makePlansHarness();

    h.log.append(PLAN_LOG, "not json\n{}\n");
    h.write("review.comment_asked");
    h.write("plan.submitted");
    await h.poll();

    expect(h.open()).toHaveLength(1);
  });

  test("a restart goes on from the saved offset and reads nothing twice", async () => {
    const h = await makePlansHarness();
    h.write("plan.submitted");
    await h.poll();
    const restarted = new PlanTailService(h.ctx);
    h.write("plan.approved");

    await restarted.poll();
    await restarted.poll();

    expect(h.wakes().filter((wake) => wake.startsWith("plan_decision"))).toHaveLength(1);
  });

  test("a truncated log is read again from its start", async () => {
    const h = await makePlansHarness();
    h.write("plan.submitted");
    h.write("plan.approved");
    await h.poll();

    h.log.replace(PLAN_LOG, "");
    h.write("plan.submitted", { planId: "p-bbbbbb", reviewId: "r8", title: "Second" });
    await h.poll();

    expect(h.open()).toHaveLength(1);
    expect(h.open()[0]).toContain("Second");
  });

  test("a rotated log, a new file that is already longer, is read from its start", async () => {
    const h = await makePlansHarness();
    h.write("plan.submitted");
    await h.poll();

    h.log.replace(
      PLAN_LOG,
      line("p-n1", "r11") + line("p-n2", "r12") + line("p-n3", "r13"),
      true,
    );
    await h.poll();

    // The plan of the old file is still open, and the three new ones joined it.
    expect(h.open()).toHaveLength(4);
  });

  test("a log that is deleted and comes back is read from its start", async () => {
    const h = await makePlansHarness();
    h.write("plan.submitted");
    await h.poll();

    h.log.remove(PLAN_LOG);
    await h.poll();
    h.write("plan.submitted", { planId: "p-bbbbbb", reviewId: "r8" });
    await h.poll();

    expect(h.open()).toHaveLength(2);
  });

  test("a log that does not exist yet is not an error, and its first line is read", async () => {
    const log = makePlanEventLogFake();
    const signals = makeSignalsHarness(configFrom({}), { planEventLog: log });
    const tail = new PlanTailService(signals.ctx);

    await tail.poll();
    log.append(
      PLAN_LOG,
      `${JSON.stringify({ type: "plan.submitted", reviewId: "r1", planId: "p-1", projectKey: "k", version: 1, terminal: "t-agent", title: "T", ts: 1, url: "u" })}\n`,
    );
    await tail.poll();

    expect(signals.database.query("SELECT id FROM queue_events", [])).toHaveLength(1);
  });

  test("a read that fails is logged and tried again next time", async () => {
    const logger = makeLoggerFake();
    const failing = {
      read: () => Promise.resolve({ ok: false as const, error: { message: "EIO" } }),
      watch: () => () => undefined,
    };
    const signals = makeSignalsHarness(configFrom({}), { planEventLog: failing, logger });

    await new PlanTailService(signals.ctx).poll();

    expect(
      logger.entries.some(
        (entry) =>
          entry.level === "warn" &&
          entry.message.includes("cannot read") &&
          entry.message.includes("EIO"),
      ),
    ).toBe(true);
  });
});

describe("when the tail reads", () => {
  test("a change in the log's folder makes it due at once and nudges the loop", async () => {
    const h = await makePlansHarness();
    let nudges = 0;
    h.tail.start(() => {
      nudges += 1;
    });
    await h.tail.tick();
    const idle = h.tail.nextDueAt();

    h.write("plan.submitted");

    expect(nudges).toBe(1);
    expect(h.tail.nextDueAt()).toBe(h.clock.nowMs());
    expect(idle).toBe(h.clock.nowMs() + 5000);
    await h.tail.tick();
    expect(h.open()).toHaveLength(1);
    h.tail.stop();
    expect(h.log.watchers()).toBe(0);
  });

  test("without a change it reads every poll_s, not before", async () => {
    const h = await makePlansHarness();
    await h.tail.tick();
    h.write("plan.submitted");

    h.clock.advanceMs(4999);
    await h.tail.tick();
    const early = h.open();
    h.clock.advanceMs(1);
    await h.tail.tick();

    expect(early).toEqual([]);
    expect(h.open()).toHaveLength(1);
  });
});

describe("the fallback for a plan no line announces", () => {
  test("a submit call with no line moves the agent to waiting_person after fallback_s", async () => {
    const h = await makePlansHarness();
    await h.hook("PreToolUse", {
      tool_name: "mcp__agent-plan-review__plan_review_submit",
      tool_input: {},
    });
    const duringWait = h.agentState();

    h.clock.advanceMs(9999);
    await h.tail.tick();
    const early = h.agentState();
    h.clock.advanceMs(1);
    await h.tail.tick();

    expect(duringWait).toBe("working");
    expect(early).toBe("working");
    expect(h.agentState()).toBe("waiting_person");
  });

  test("a line that arrives in time cancels it, so nothing is doubled", async () => {
    const h = await makePlansHarness();
    await h.hook("PreToolUse", {
      tool_name: "mcp__agent-plan-review__plan_review_submit",
      tool_input: {},
    });

    h.write("plan.submitted");
    await h.poll();
    h.write("plan.approved");
    await h.poll();
    h.clock.advanceMs(20_000);
    await h.tail.tick();

    expect(h.agentState()).toBe("working");
  });

  test("a check call alone starts no fallback, and a replayed submit starts none either", async () => {
    const h = await makePlansHarness();
    await h.hook("PreToolUse", {
      tool_name: "mcp__agent-plan-review__plan_review_check",
      tool_input: {},
    });
    await h.hook(
      "PreToolUse",
      { tool_name: "mcp__agent-plan-review__plan_review_submit", tool_input: {} },
      undefined,
      true,
    );

    h.clock.advanceMs(60_000);
    await h.tail.tick();

    expect(h.agentState()).toBe("working");
  });
});
