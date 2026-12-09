import { describe, expect, test } from "bun:test";

import { configFrom } from "@/testing/fixtures/journal.fixture.ts";
import {
  makePlansHarness,
  PLAN_LOG,
  type PlansHarness,
} from "@/testing/fixtures/plans.fixture.ts";
import { AGENT_TERMINAL, ORCH_TERMINAL } from "@/testing/fixtures/signals.fixture.ts";

/** The wakes plan review raised; the agent's own move to waiting_person wakes too. */
function planWakes(h: PlansHarness): readonly string[] {
  return h.wakes().filter((wake) => wake.startsWith("plan_"));
}

describe("a plan is submitted", () => {
  test("one plan_review event holds the title, the version, the link and the agent, and the agent waits", async () => {
    const h = await makePlansHarness();

    h.write("plan.submitted");
    await h.poll();

    expect(h.open()).toHaveLength(1);
    const [event] = h.events.live(null);
    expect(event).toMatchObject({
      kind: "plan_review",
      state: "open",
      priority: 2,
      title: "Ship it",
      line: "plan v1 from billing / lane waits for review",
      agentId: "ag-1",
      createdBy: "plan_review",
      dedupeKey: "plan:p-aaaaaa",
      plan: {
        reviewId: "r1",
        planId: "p-aaaaaa",
        version: 1,
        status: "pending",
        url: "http://localhost:4620/?project=repo.p-aaaaaa&version=1&review=r1",
      },
    });
    expect(event?.blocks).toContainEqual({
      type: "links",
      items: [
        {
          kind: "plan_review",
          label: "Open in plan review",
          url: "http://localhost:4620/?project=repo.p-aaaaaa&version=1&review=r1",
        },
      ],
    });
    expect(h.agentState()).toBe("waiting_person");
  });

  test("the same line twice is one event", async () => {
    const h = await makePlansHarness();

    h.write("plan.submitted");
    h.write("plan.submitted");
    await h.poll();

    expect(h.open()).toHaveLength(1);
  });

  test("a new version while the plan waits updates the event, it does not add one", async () => {
    const h = await makePlansHarness();
    h.write("plan.submitted");
    await h.poll();
    const [before] = h.events.live(null);

    h.write("plan.submitted", { reviewId: "r2", version: 2, title: "Ship it, revised" });
    await h.poll();

    const [after] = h.events.live(null);
    expect(h.open()).toHaveLength(1);
    expect(after).toMatchObject({
      id: before?.id,
      title: "Ship it, revised",
      plan: { reviewId: "r2", version: 2, status: "pending" },
    });
  });

  test("a terminal orch does not supervise is ignored", async () => {
    const h = await makePlansHarness();

    h.write("plan.submitted", { terminal: "t-stranger" });
    h.log.append(
      PLAN_LOG,
      `${JSON.stringify({ type: "plan.submitted", reviewId: "r9", planId: "p-bbbbbb", projectKey: "k", version: 1, title: "No terminal", ts: 1, url: "u" })}\n`,
    );
    await h.poll();

    expect(h.open()).toEqual([]);
  });

  test("an orchestrator's own plan is an event with no agent", async () => {
    const h = await makePlansHarness();

    h.write("plan.submitted", { terminal: ORCH_TERMINAL });
    await h.poll();

    expect(h.events.live(null)[0]).toMatchObject({
      agentId: null,
      orchestratorId: "or-1",
    });
    expect(h.agentState()).toBe("working");
  });
});

describe("a plan is decided", () => {
  test("approval resolves the event, frees the agent and wakes the orchestrator", async () => {
    const h = await makePlansHarness();
    h.write("plan.submitted");
    await h.poll();

    h.write("plan.approved", { commentCount: 0 });
    await h.poll();

    expect(h.open()).toEqual([]);
    const event = h.events.latestByDedupeKey("plan:p-aaaaaa");
    expect(event).toMatchObject({
      state: "resolved",
      resolution: { by: "plan_review", reason: "approved in plan review" },
      plan: { status: "approved" },
    });
    expect(h.agentState()).toBe("working");
    expect(planWakes(h)).toEqual(["plan_decision | lane's plan Ship it v1 was approved"]);
  });

  test("a decision read twice wakes once", async () => {
    const h = await makePlansHarness();
    h.write("plan.submitted");
    h.write("plan.approved");
    h.write("plan.approved");
    await h.poll();

    expect(planWakes(h)).toHaveLength(1);
  });

  test("a rejected plan resolves and wakes with the word rejected", async () => {
    const h = await makePlansHarness();
    h.write("plan.submitted");
    h.write("plan.rejected");
    await h.poll();

    expect(planWakes(h)).toEqual(["plan_decision | lane's plan Ship it v1 was rejected"]);
    expect(h.events.latestByDedupeKey("plan:p-aaaaaa")?.plan?.status).toBe("rejected");
  });

  test("a decision on a version the event no longer follows changes nothing", async () => {
    const h = await makePlansHarness();
    h.write("plan.submitted");
    h.write("plan.submitted", { reviewId: "r2", version: 2 });
    h.write("plan.rejected", { reviewId: "r1" });
    await h.poll();

    expect(h.open()).toHaveLength(1);
    expect(planWakes(h)).toEqual([]);
  });

  test("a decision on a plan orch never saw is ignored", async () => {
    const h = await makePlansHarness();

    h.write("plan.approved", { planId: "p-zzzzzz", reviewId: "r7" });
    await h.poll();

    expect(planWakes(h)).toEqual([]);
  });

  test("changes requested on v1 and a resubmit as v2 is still one event, now v2 and open", async () => {
    const h = await makePlansHarness();
    h.write("plan.submitted");
    await h.poll();
    const [first] = h.events.live(null);
    h.write("plan.changes_requested", { commentCount: 2 });
    await h.poll();
    const sentBack = h.events.latestByDedupeKey("plan:p-aaaaaa");

    h.write("plan.submitted", { reviewId: "r2", version: 2, title: "Ship it, v2" });
    await h.poll();

    expect(sentBack).toMatchObject({
      state: "resolved",
      plan: { status: "changes_requested" },
    });
    expect(h.agentState()).toBe("waiting_person");
    expect(h.open()).toEqual([`${first?.id} open v2 Ship it, v2`]);
    expect(h.events.latestByDedupeKey("plan:p-aaaaaa")).toMatchObject({
      id: first?.id,
      resolution: null,
      plan: { reviewId: "r2", status: "pending" },
    });
    expect(planWakes(h)).toEqual([
      "plan_decision | lane's plan Ship it v1 was sent back with changes requested",
    ]);
  });

  test("after v3 is approved, a later plan under the same key opens a new event", async () => {
    const h = await makePlansHarness();
    h.write("plan.submitted");
    h.write("plan.approved");
    await h.poll();

    h.write("plan.submitted", { reviewId: "r5", version: 2 });
    await h.poll();

    expect(h.open()).toHaveLength(1);
    expect(h.events.live(null)[0]?.plan?.reviewId).toBe("r5");
  });

  test("replaying the whole log creates nothing the first pass did not", async () => {
    const h = await makePlansHarness();
    h.write("plan.submitted");
    h.write("plan.changes_requested");
    h.write("plan.submitted", { reviewId: "r2", version: 2 });
    h.write("plan.approved", { reviewId: "r2", version: 2 });
    await h.poll();
    const wakes = planWakes(h);

    h.write("plan.approved", { reviewId: "r2", version: 2 });
    await h.poll();

    expect(h.open()).toEqual([]);
    expect(planWakes(h)).toEqual(wakes);
    expect(planWakes(h)).toHaveLength(2);
  });
});

describe("review_plans for the orchestrator", () => {
  const ON = configFrom({
    orchestrators: { billing: { review_plans: true } },
    plan_review: { orchestrator_review_min: 10 },
  });

  test("off: the event is open for the user at once and the orchestrator gets no review wake", async () => {
    const h = await makePlansHarness(
      configFrom({ orchestrators: { billing: { review_plans: false } } }),
    );

    h.write("plan.submitted");
    await h.poll();

    expect(h.events.live(null)[0]?.state).toBe("open");
    expect(planWakes(h)).toEqual([]);
  });

  test("on: the plan is held, snoozed, while the orchestrator is woken to review it first", async () => {
    const h = await makePlansHarness(ON);

    h.write("plan.submitted");
    await h.poll();

    const [event] = h.events.live(null);
    expect(event).toMatchObject({
      state: "snoozed",
      snoozedUntil: h.clock.nowMs() + 600_000,
    });
    expect(planWakes(h)).toEqual([
      `plan_to_review | lane's plan Ship it v1 waits for your review first: read it with the plan_review tools (review r1), comment, then run orch plans forward ${event?.id} to send it to the user; it goes by itself in 10 min`,
    ]);
    expect(h.agentState()).toBe("waiting_person");
  });

  test("on: when the time is up the plan reaches the user by itself", async () => {
    const h = await makePlansHarness(ON);
    h.write("plan.submitted");
    await h.poll();

    h.clock.advanceMs(600_001);
    await h.call("events.list", {}, null);

    expect(h.events.live(null)[0]?.state).toBe("open");
  });

  test("on: a new version while held wakes the orchestrator again, and the plan stays held", async () => {
    const h = await makePlansHarness(ON);
    h.write("plan.submitted");
    await h.poll();

    h.write("plan.submitted", { reviewId: "r2", version: 2 });
    await h.poll();

    expect(h.events.live(null)[0]?.state).toBe("snoozed");
    expect(planWakes(h)).toHaveLength(2);
    expect(planWakes(h)[1]).toContain("Ship it v2 waits for your review first");
  });

  test("on: a plan sent back and resubmitted is held for the orchestrator again", async () => {
    const h = await makePlansHarness(ON);
    h.write("plan.submitted");
    h.write("plan.changes_requested");
    h.write("plan.submitted", { reviewId: "r2", version: 2 });
    await h.poll();

    expect(h.events.live(null)[0]?.state).toBe("snoozed");
    expect(planWakes(h).filter((wake) => wake.startsWith("plan_to_review"))).toHaveLength(
      2,
    );
  });

  test("on: the orchestrator's own plan is not held, nobody reviews it first", async () => {
    const h = await makePlansHarness(ON);

    h.write("plan.submitted", { terminal: ORCH_TERMINAL });
    await h.poll();

    expect(h.events.live(null)[0]?.state).toBe("open");
  });

  test("on for another orchestrator does not hold this one's plans", async () => {
    const h = await makePlansHarness(
      configFrom({ orchestrators: { docs: { review_plans: true } } }),
    );

    h.write("plan.submitted", { terminal: AGENT_TERMINAL });
    await h.poll();

    expect(h.events.live(null)[0]?.state).toBe("open");
  });
});
