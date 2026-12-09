import { describe, expect, test } from "bun:test";

import type { JsonRecord } from "@/core/types/json.typedefs.ts";
import { AgentsService } from "@/modules/agents/index.ts";
import { AgentRepository } from "@/modules/journal/index.ts";
import { configFrom } from "@/testing/fixtures/journal.fixture.ts";
import {
  CHECK_TOOL,
  entry,
  makePlansHarness,
  type PlansHarness,
  SUBMIT_TOOL,
} from "@/testing/fixtures/plans.fixture.ts";
import { AGENT_ID, ORCH_TERMINAL } from "@/testing/fixtures/signals.fixture.ts";

const KEY = "repo.p-aaaaaa";

function planWakes(h: PlansHarness): readonly string[] {
  return h.wakes().filter((wake) => wake.startsWith("plan_"));
}

function planEvents(h: PlansHarness) {
  return h.database.query<{ id: string; state: string }>(
    "SELECT id, state FROM queue_events WHERE kind = 'plan_review'",
    [],
  );
}

/** The agent goes back to work, as it would after a restart that lost its state. */
function sendBackToWork(h: PlansHarness): void {
  const agent = new AgentRepository(h.ctx).byId(AGENT_ID);
  if (agent === null) throw new Error("no agent");
  new AgentsService(h.ctx).observe(agent, { kind: "prompt", byPerson: false }, "test");
}

describe("the newest version of a plan counts", () => {
  test("older versions that still say pending are ignored: one event, at the newest version", async () => {
    const h = await makePlansHarness();
    h.review({ version: 1 });
    h.review({ version: 2 });
    h.review({ version: 3, status: "rejected", reason: "The human reviewed it." });
    const newest = h.review({ version: 5 });
    h.review({ version: 4, status: "rejected", reason: "The human reviewed it." });
    h.api.setText(KEY, 5, { rootTitle: "The plan, v5", markdown: null });

    const out = await h.reconcile.run(false);

    expect(out.problem).toBeNull();
    expect(out.rows).toEqual([
      {
        terminal: "t-agent",
        planId: "p-aaaaaa",
        version: 5,
        reviewId: newest.reviewId,
        title: "The plan, v5",
        status: "pending",
        action: "open",
        eventId: planEvents(h)[0]?.id ?? "",
      },
    ]);
    expect(planEvents(h)).toHaveLength(1);
    const [event] = h.events.live(null);
    expect(event).toMatchObject({
      title: "The plan, v5",
      dedupeKey: "plan:p-aaaaaa",
      plan: { reviewId: newest.reviewId, version: 5, status: "pending", url: newest.url },
    });
    expect(h.agentState()).toBe("waiting_person");
  });

  test("a newest version that was decided closes the event that still follows an older one", async () => {
    const h = await makePlansHarness();
    h.review({ version: 1 });
    await h.reconcile.run(false);
    h.review({ version: 2, status: "approved" });

    const out = await h.reconcile.run(false);

    expect(out.rows).toMatchObject([
      { action: "resolve", version: 2, status: "approved" },
    ]);
    expect(planEvents(h)).toEqual([{ id: expect.any(String), state: "resolved" }]);
    expect(h.agentState()).toBe("working");
    expect(planWakes(h)).toEqual([expect.stringContaining("plan_decision")]);
  });

  test("a rejected review is changes requested, and the next version reopens the same event", async () => {
    const h = await makePlansHarness();
    h.review({ version: 1 });
    await h.reconcile.run(false);
    h.review({ version: 2, status: "rejected", reason: "Address every comment." });
    await h.reconcile.run(false);
    h.review({ version: 3 });

    const out = await h.reconcile.run(false);

    expect(out.rows).toMatchObject([{ action: "reopen", version: 3 }]);
    expect(planEvents(h)).toHaveLength(1);
    expect(h.events.live(null)[0]?.plan?.version).toBe(3);
  });

  test("a plan deleted under its review is rejected, not sent back", async () => {
    const h = await makePlansHarness();
    h.review({ version: 1 });
    await h.reconcile.run(false);
    h.review({
      version: 1,
      status: "rejected",
      createdAt: 1_800_000_000_000,
      reason:
        "This plan was deleted in the review UI — re-present or ask the user how to proceed.",
    });

    await h.reconcile.run(false);

    const [row] = h.database.query<{ plan: string }>(
      "SELECT plan FROM queue_events WHERE kind = 'plan_review'",
      [],
    );
    expect(JSON.parse(row?.plan ?? "{}")).toMatchObject({ status: "rejected" });
  });

  test("a decided plan that orch never had makes no event", async () => {
    const h = await makePlansHarness();
    h.review({ version: 1, status: "approved" });

    const out = await h.reconcile.run(false);

    expect(out.rows).toEqual([]);
    expect(planEvents(h)).toEqual([]);
  });

  test("a version that another terminal sent on is the newest, and that terminal's owner counts", async () => {
    const h = await makePlansHarness();
    h.review({ version: 1 });
    h.review({ version: 2, terminal: ORCH_TERMINAL });

    const out = await h.reconcile.run(false);

    expect(out.rows).toMatchObject([
      { version: 2, terminal: ORCH_TERMINAL, action: "open" },
    ]);
    expect(planEvents(h)).toHaveLength(1);
    expect(h.events.live(null)[0]).toMatchObject({ agentId: null, plan: { version: 2 } });
  });
});

describe("running it again", () => {
  test("a second run changes nothing: no row, no new event, no new wake", async () => {
    const h = await makePlansHarness();
    h.review({ version: 1 });
    h.review({ version: 2 });
    await h.reconcile.run(false);
    const events = planEvents(h);
    const wakes = h.wakes();

    const again = await h.reconcile.run(false);

    expect(again.rows).toEqual([]);
    expect(planEvents(h)).toEqual(events);
    expect(h.wakes()).toEqual(wakes);
  });

  test("a new version while it waits updates the event instead of adding one", async () => {
    const h = await makePlansHarness();
    h.review({ version: 1 });
    await h.reconcile.run(false);
    h.review({ version: 2 });

    const out = await h.reconcile.run(false);

    expect(out.rows).toMatchObject([{ action: "update", version: 2 }]);
    expect(planEvents(h)).toHaveLength(1);
    expect(h.events.live(null)[0]?.plan?.version).toBe(2);
  });

  test("an agent that is not waiting for a plan that waits is put back in waiting_person", async () => {
    const h = await makePlansHarness();
    h.review({ version: 1 });
    await h.reconcile.run(false);
    sendBackToWork(h);
    expect(h.agentState()).toBe("working");

    const out = await h.reconcile.run(false);

    expect(out.rows).toMatchObject([{ action: "hold", version: 1 }]);
    expect(h.agentState()).toBe("waiting_person");
    expect(planEvents(h)).toHaveLength(1);
  });
});

describe("the log and the reconcile together", () => {
  test("a plan the log announced and the reconcile finds is one event", async () => {
    const h = await makePlansHarness();
    const review = h.review({ version: 1 });
    h.write("plan.submitted", { reviewId: review.reviewId, url: review.url });
    await h.poll();

    const out = await h.reconcile.run(false);

    expect(out.rows).toEqual([]);
    expect(planEvents(h)).toHaveLength(1);
  });

  test("the reconcile first, then the log line for the same review: still one event", async () => {
    const h = await makePlansHarness();
    const review = h.review({ version: 1 });
    await h.reconcile.run(false);

    h.write("plan.submitted", { reviewId: review.reviewId, url: review.url });
    await h.poll();

    expect(planEvents(h)).toHaveLength(1);
  });

  test("a late log line for an older version does not move the event back", async () => {
    const h = await makePlansHarness();
    h.review({ version: 1 });
    const newest = h.review({ version: 2 });
    await h.reconcile.run(false);

    h.write("plan.submitted", { reviewId: "r-old", version: 1 });
    await h.poll();

    expect(h.events.live(null)[0]?.plan).toMatchObject({
      reviewId: newest.reviewId,
      version: 2,
    });
  });

  test("a decision the log carries after the reconcile found the plan resolves that event", async () => {
    const h = await makePlansHarness();
    const review = h.review({ version: 1 });
    await h.reconcile.run(false);

    h.write("plan.approved", { reviewId: review.reviewId });
    await h.poll();

    expect(planEvents(h)).toEqual([{ id: expect.any(String), state: "resolved" }]);
  });
});

describe("what it does not do", () => {
  test("a dry run reports what it would do and changes nothing", async () => {
    const h = await makePlansHarness();
    h.review({ version: 1 });
    h.review({ version: 2 });

    const out = await h.reconcile.run(true);

    expect(out).toMatchObject({
      dryRun: true,
      rows: [{ action: "open", version: 2, eventId: null }],
    });
    expect(planEvents(h)).toEqual([]);
    expect(h.agentState()).toBe("working");
  });

  test("a review from a terminal orch does not own is ignored", async () => {
    const h = await makePlansHarness();
    h.review({ terminal: "t-stranger" });

    const out = await h.reconcile.run(false);

    expect(out.rows).toEqual([]);
    expect(planEvents(h)).toEqual([]);
  });

  test("a server that is not running stops the pass with the reason and changes nothing", async () => {
    const h = await makePlansHarness();
    h.review({ version: 1 });
    h.api.failWith({ kind: "unavailable", message: "plan review is not running" });

    const out = await h.reconcile.run(false);

    expect(out).toMatchObject({ rows: [], problem: "plan review is not running" });
    expect(planEvents(h)).toEqual([]);
  });

  test("the title falls back to the first heading, then to the project key", async () => {
    const h = await makePlansHarness();
    h.review({ version: 1 });
    h.api.setText(KEY, 1, {
      rootTitle: null,
      markdown: "intro\n\n## The heading ##\n\ntext",
    });
    const other = await makePlansHarness();
    other.review({ version: 1 });

    await h.reconcile.run(false);
    await other.reconcile.run(false);

    expect(h.events.live(null)[0]?.title).toBe("The heading");
    expect(other.events.live(null)[0]?.title).toBe(KEY);
  });
});

describe("the loop's ticker", () => {
  test("it runs at once, then not again until reconcile_s has passed", async () => {
    const h = await makePlansHarness();
    h.review({ version: 1 });

    await h.reconcile.tick();
    const afterFirst = h.api.calls().length;
    await h.reconcile.tick();
    const afterSecond = h.api.calls().length;
    h.clock.advanceMs(61_000);
    await h.reconcile.tick();

    expect(afterFirst).toBeGreaterThan(0);
    expect(afterSecond).toBe(afterFirst);
    expect(h.api.calls().length).toBeGreaterThan(afterSecond);
    expect(planEvents(h)).toHaveLength(1);
  });

  test("it is due now before the first run and a minute after it", async () => {
    const h = await makePlansHarness();
    const before = h.reconcile.nextDueAt();

    await h.reconcile.tick();

    expect(before).toBe(h.clock.nowMs());
    expect(h.reconcile.nextDueAt()).toBe(h.clock.nowMs() + 60_000);
  });
});

const BACKGROUND_NOTICE =
  "MCP tool plan_review_check is still running after 120s. It was moved to the background as task k1x and keeps running.";

/** A transcript of an agent that sent the plan `review` and then called plan_review_check
 * for it. `finished`: the call came back (the plan still pending); `background`: it came
 * back only to say it went on as a background task; `running`: it has no result. */
function waitingIn(
  review: { readonly createdAt: number; readonly reviewId: string },
  check: "finished" | "background" | "running" = "finished",
) {
  const at = review.createdAt + 1000;
  return [
    entry.prompt(review.createdAt - 60_000, "write the plan"),
    entry.tool(review.createdAt - 100, SUBMIT_TOOL),
    entry.result(review.createdAt + 50, review.createdAt - 100),
    entry.tool(at, CHECK_TOOL, { reviewId: review.reviewId }),
    ...(check === "running"
      ? []
      : [
          entry.result(
            at + 120_000,
            at,
            check === "background" ? BACKGROUND_NOTICE : "still pending",
          ),
        ]),
  ];
}

describe("a pending plan waits on the user only when the agent has not moved on", () => {
  test("only the newest plan of a terminal counts, across all its plans", async () => {
    const h = await makePlansHarness();
    h.review({ projectKey: "repo.p-aaaaaa", version: 1 });
    const newest = h.review({ projectKey: "repo.p-bbbbbb", version: 1 });

    const out = await h.reconcile.run(false);

    expect(out.rows).toMatchObject([{ planId: "p-bbbbbb", action: "open" }]);
    expect(out.ignored).toEqual([
      {
        terminal: "t-agent",
        planId: "p-aaaaaa",
        version: 1,
        reviewId: "r1",
        reason: expect.stringContaining("not the newest plan of t-agent: p-bbbbbb v1"),
        eventId: null,
      },
    ]);
    expect(h.events.live(null)).toMatchObject([{ plan: { reviewId: newest.reviewId } }]);
    expect(h.agentState()).toBe("waiting_person");
  });

  test("a later plan that was decided still makes the older pending one abandoned", async () => {
    const h = await makePlansHarness();
    h.review({ projectKey: "repo.p-aaaaaa", version: 1 });
    h.review({ projectKey: "repo.p-bbbbbb", version: 1, status: "approved" });

    const out = await h.reconcile.run(false);

    expect(out.rows).toEqual([]);
    expect(out.ignored).toMatchObject([{ planId: "p-aaaaaa" }]);
    expect(planEvents(h)).toEqual([]);
  });

  test("a later prompt in the transcript means the agent moved on: ignored, no event, no state change", async () => {
    const h = await makePlansHarness();
    const review = h.review({ version: 1 });
    await h.transcript([
      ...waitingIn(review),
      entry.prompt(review.createdAt + 5000, "now look at the other thing"),
    ]);

    const out = await h.reconcile.run(false);

    expect(out.rows).toEqual([]);
    expect(out.ignored).toMatchObject([
      { planId: "p-aaaaaa", reason: expect.stringContaining("a prompt came at") },
    ]);
    expect(planEvents(h)).toEqual([]);
    expect(h.agentState()).toBe("working");
  });

  test("a task notice, a tool result and a hook's note after the plan are not prompts", async () => {
    const h = await makePlansHarness();
    const review = h.review({ version: 1 });
    await h.transcript([
      ...waitingIn(review),
      entry.result(review.createdAt + 2000),
      entry.prompt(review.createdAt + 3000, "<task-notification> <task-id>x</task-id>"),
      {
        ...entry.prompt(review.createdAt + 4000, "Stop hook feedback: still waiting"),
        isMeta: true,
      },
    ]);

    const out = await h.reconcile.run(false);

    expect(out.ignored).toEqual([]);
    expect(out.rows).toMatchObject([{ action: "open" }]);
    expect(h.agentState()).toBe("waiting_person");
  });

  test("an agent whose last tool call is plan_review_check still waits, and one that ran another tool does not", async () => {
    const waiting = await makePlansHarness();
    const submitted = waiting.review({ version: 1 });
    await waiting.transcript(waitingIn(submitted));
    const moved = await makePlansHarness();
    const old = moved.review({ version: 1 });
    await moved.transcript([...waitingIn(old), entry.tool(old.createdAt + 9000, "Bash")]);

    const stillWaiting = await waiting.reconcile.run(false);
    const gone = await moved.reconcile.run(false);

    expect(stillWaiting.rows).toMatchObject([{ action: "open", version: 1 }]);
    expect(planEvents(waiting)).toHaveLength(1);
    expect(gone.rows).toEqual([]);
    expect(gone.ignored).toMatchObject([
      { reason: expect.stringContaining("its last tool call is Bash") },
    ]);
    expect(planEvents(moved)).toEqual([]);
  });

  test("a prompt typed before the plan was sent does not count", async () => {
    const h = await makePlansHarness();
    const review = h.review({ version: 1 });
    await h.transcript(waitingIn(review));

    const out = await h.reconcile.run(false);

    expect(out.rows).toMatchObject([{ action: "open" }]);
  });
});

describe("a check that still runs is the agent waiting, whatever it was asked since", () => {
  const AFTER = [
    (review: { createdAt: number }) =>
      entry.prompt(review.createdAt + 5_000_000, "set yourself in review status"),
    (review: { createdAt: number }) => entry.tool(review.createdAt + 5_001_000, "Bash"),
  ];

  async function afterwards(
    check: "background" | "running",
    more: (review: { createdAt: number }) => readonly JsonRecord[] = () => [],
  ) {
    const h = await makePlansHarness();
    const review = h.review({ version: 1 });
    await h.transcript([
      ...waitingIn(review, check),
      ...AFTER.map((make) => make(review)),
      ...more(review),
    ]);
    return h.reconcile.run(false).then((out) => ({ h, out }));
  }

  test("a check that went on as a background task, with no notice of its end, waits even after a prompt and another tool", async () => {
    const { h, out } = await afterwards("background");

    expect(out.ignored).toEqual([]);
    expect(out.rows).toMatchObject([{ action: "open", version: 1 }]);
    expect(h.agentState()).toBe("waiting_person");
  });

  test("a check call with no result yet waits", async () => {
    const { out } = await afterwards("running");

    expect(out.rows).toMatchObject([{ action: "open" }]);
  });

  test("a notice that the background task ended means the check is over, and the prompt then counts", async () => {
    const { out } = await afterwards("background", (review) => [
      entry.prompt(
        review.createdAt + 4_000_000,
        "<task-notification>\n<task-id>k1x</task-id>\n<status>completed</status>",
      ),
    ]);

    expect(out.rows).toEqual([]);
    expect(out.ignored).toMatchObject([
      { reason: expect.stringContaining("no plan_review_check of it is still running") },
    ]);
  });

  test("a TaskStop of the task ends it too", async () => {
    const { out } = await afterwards("background", (review) => [
      entry.tool(review.createdAt + 4_000_000, "TaskStop", { task_id: "k1x" }),
    ]);

    expect(out.rows).toEqual([]);
    expect(out.ignored).toHaveLength(1);
  });

  test("a check that runs for another review does not make this one wait", async () => {
    const h = await makePlansHarness();
    const review = h.review({ version: 1 });
    await h.transcript([
      ...waitingIn(review, "finished"),
      entry.tool(review.createdAt + 2_000_000, CHECK_TOOL, { reviewId: "someone-else" }),
      entry.prompt(review.createdAt + 3_000_000, "other work"),
    ]);

    const out = await h.reconcile.run(false);

    expect(out.rows).toEqual([]);
    expect(out.ignored).toHaveLength(1);
  });
});

describe("without a transcript the age of the plan decides", () => {
  const HOUR = 3_600_000;

  test("no transcript is known: a plan of the last 24 hours waits, an older one is ignored", async () => {
    const fresh = await makePlansHarness();
    fresh.review({ version: 1, createdAt: fresh.clock.nowMs() - 23 * HOUR });
    const stale = await makePlansHarness();
    stale.review({ version: 1, createdAt: stale.clock.nowMs() - 25 * HOUR });

    const waiting = await fresh.reconcile.run(false);
    const abandoned = await stale.reconcile.run(false);

    expect(waiting.rows).toMatchObject([{ action: "open" }]);
    expect(abandoned.rows).toEqual([]);
    expect(abandoned.ignored).toMatchObject([
      {
        reason: expect.stringContaining(
          "no transcript is known for it, and it was sent 2023-11-13T",
        ),
      },
    ]);
    expect(planEvents(stale)).toEqual([]);
  });

  test("a transcript that cannot be read falls back the same way, with the configured age", async () => {
    const h = await makePlansHarness(
      configFrom({ plan_review: { backfill_max_age_h: 2 } }),
    );
    h.review({ version: 1, createdAt: h.clock.nowMs() - 3 * HOUR });
    await h.hook("UserPromptSubmit", {
      session_id: "s2",
      transcript_path: "/missing.jsonl",
      prompt: "go on",
    });

    const out = await h.reconcile.run(false);

    expect(out.ignored).toMatchObject([
      {
        reason: expect.stringContaining(
          "its transcript cannot be read (no transcript: /missing.jsonl)",
        ),
      },
    ]);
  });

  test("an orchestrator's terminal has no transcript to read, so its plan follows the age too", async () => {
    const h = await makePlansHarness();
    h.review({ version: 1, terminal: ORCH_TERMINAL });

    const out = await h.reconcile.run(false);

    expect(out.rows).toMatchObject([{ action: "open", terminal: ORCH_TERMINAL }]);
  });
});

describe("a plan that stops waiting lets its agent go", () => {
  test("an event for a plan that the agent has since moved on from is closed, and an agent whose last hook was a tool goes back to working", async () => {
    const h = await makePlansHarness();
    const review = h.review({ version: 1 });
    await h.transcript(waitingIn(review));
    await h.reconcile.run(false);
    expect(h.agentState()).toBe("waiting_person");
    await h.hook("PreToolUse", { tool_name: "Bash", tool_input: {} });
    expect(h.agentState()).toBe("waiting_person");
    await h.transcript([
      ...waitingIn(review),
      entry.tool(review.createdAt + 9000, "Bash"),
    ]);

    const out = await h.reconcile.run(false);

    expect(out.rows).toEqual([]);
    expect(out.ignored).toMatchObject([{ eventId: expect.any(String) }]);
    expect(planEvents(h)).toEqual([{ id: expect.any(String), state: "resolved" }]);
    expect(h.agentState()).toBe("working");
    expect(planWakes(h)).toEqual([]);
  });

  test("an agent whose last hook was a Stop goes to turn_ended", async () => {
    const h = await makePlansHarness();
    const review = h.review({ version: 1 });
    await h.transcript(waitingIn(review));
    await h.reconcile.run(false);
    await h.hook("Stop", { stop_hook_active: true });
    expect(h.agentState()).toBe("waiting_person");
    await h.transcript([
      ...waitingIn(review),
      entry.tool(review.createdAt + 9000, "Bash"),
    ]);

    await h.reconcile.run(false);

    expect(planEvents(h)).toEqual([{ id: expect.any(String), state: "resolved" }]);
    expect(h.agentState()).toBe("turn_ended");
  });

  test("an older plan of the terminal whose event is open is closed when a newer plan is sent", async () => {
    const h = await makePlansHarness();
    h.review({ projectKey: "repo.p-aaaaaa", version: 1 });
    await h.reconcile.run(false);
    h.review({ projectKey: "repo.p-bbbbbb", version: 1 });

    const out = await h.reconcile.run(false);

    expect(out.rows).toMatchObject([{ planId: "p-bbbbbb", action: "open" }]);
    expect(out.ignored).toMatchObject([
      { planId: "p-aaaaaa", eventId: expect.any(String) },
    ]);
    expect(h.open()).toHaveLength(1);
    expect(h.events.live(null)[0]?.plan?.planId).toBe("p-bbbbbb");
    expect(h.agentState()).toBe("waiting_person");
  });

  test("an agent that waits for something else is not touched", async () => {
    const h = await makePlansHarness();
    const review = h.review({ version: 1 });
    await h.reconcile.run(false);
    await h.hook("Notification", {
      notification_type: "permission_prompt",
      message: "Allow Bash?",
    });
    expect(h.agentState()).toBe("waiting_permission");
    await h.transcript([
      ...waitingIn(review),
      entry.prompt(review.createdAt + 5000, "x"),
    ]);

    await h.reconcile.run(false);

    expect(h.agentState()).toBe("waiting_permission");
  });
});

describe("a plan closed by hand stays closed until a new version", () => {
  test("resolving the event keeps the reconcile from opening it again; v2 does", async () => {
    const h = await makePlansHarness();
    h.review({ version: 1 });
    await h.reconcile.run(false);
    const [event] = planEvents(h);
    await h.call("events.resolve", { id: event?.id ?? "", reason: "not mine" }, null);

    const again = await h.reconcile.run(false);

    expect(again.rows).toEqual([]);
    expect(again.ignored).toMatchObject([
      { reason: expect.stringContaining("closed by hand at v1") },
    ]);
    expect(planEvents(h)).toHaveLength(1);
    expect(h.agentState()).toBe("working");

    h.review({ version: 1 });
    const sameVersionAgain = await h.reconcile.run(false);
    expect(sameVersionAgain.rows).toEqual([]);
    expect(planEvents(h)).toHaveLength(1);

    h.review({ version: 2 });
    const next = await h.reconcile.run(false);

    expect(next.rows).toMatchObject([{ action: "open", version: 2 }]);
    expect(planEvents(h)).toHaveLength(2);
    expect(h.agentState()).toBe("waiting_person");
  });

  test("a decided plan is not a dismissed one: its new version still reopens it", async () => {
    const h = await makePlansHarness();
    h.review({ version: 1 });
    await h.reconcile.run(false);
    h.review({ version: 2, status: "rejected", reason: "Address every comment." });
    await h.reconcile.run(false);
    h.review({ version: 3 });

    const out = await h.reconcile.run(false);

    expect(out.rows).toMatchObject([{ action: "reopen", version: 3 }]);
  });
});

describe("the log and a dry run", () => {
  test("a plan.submitted line opens an event at once, whatever the transcript says", async () => {
    const h = await makePlansHarness();
    const review = h.review({ version: 1 });
    await h.transcript([
      ...waitingIn(review),
      entry.prompt(review.createdAt + 5000, "something else"),
    ]);

    h.write("plan.submitted", { reviewId: review.reviewId, url: review.url });
    await h.poll();

    expect(h.open()).toHaveLength(1);
    expect(h.agentState()).toBe("waiting_person");
  });

  test("a dry run names each ignored plan, and the event it would close, and closes nothing", async () => {
    const h = await makePlansHarness();
    h.review({ projectKey: "repo.p-aaaaaa", version: 1 });
    await h.reconcile.run(false);
    h.review({ projectKey: "repo.p-bbbbbb", version: 1 });

    const out = await h.reconcile.run(true);

    expect(out.ignored).toMatchObject([
      {
        planId: "p-aaaaaa",
        eventId: expect.any(String),
        reason: expect.stringContaining("p-bbbbbb v1 was sent later"),
      },
    ]);
    expect(h.open()).toHaveLength(1);
    expect(h.events.live(null)[0]?.plan?.planId).toBe("p-aaaaaa");
    expect(h.agentState()).toBe("waiting_person");
  });
});
