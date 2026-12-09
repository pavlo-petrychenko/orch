import { expect, test } from "bun:test";

import { configFrom } from "@/testing/fixtures/journal.fixture.ts";
import { makePlansHarness } from "@/testing/fixtures/plans.fixture.ts";
import { AGENT_TERMINAL, ORCH_TERMINAL } from "@/testing/fixtures/signals.fixture.ts";

test("orch plans lists the plans that wait, with who sent them and the link", async () => {
  const h = await makePlansHarness();
  h.write("plan.submitted");
  await h.poll();
  const [event] = h.events.live(null);

  const listed = await h.call("plans.list", {}, null);

  expect(listed).toEqual({
    ok: true,
    value: {
      now: h.clock.nowMs(),
      plans: [
        {
          eventId: event?.id ?? "",
          state: "open",
          title: "Ship it",
          version: 1,
          from: "billing / lane",
          reviewId: "r1",
          url: "http://localhost:4620/?project=repo.p-aaaaaa&version=1&review=r1",
          createdAt: h.clock.nowMs(),
          heldUntil: null,
        },
      ],
    },
  });
});

test("a decided plan, and a question, are not in the list", async () => {
  const h = await makePlansHarness();
  h.write("plan.submitted");
  h.write("plan.approved");
  await h.poll();
  await h.call(
    "events.create",
    { kind: "general", title: "Note", blocks: [{ type: "text", text: "hi" }] },
    AGENT_TERMINAL,
  );

  const listed = await h.call("plans.list", {}, null);

  expect(listed).toMatchObject({ ok: true, value: { plans: [] } });
});

test("a plan an orchestrator holds back shows until when", async () => {
  const h = await makePlansHarness(
    configFrom({ orchestrators: { billing: { review_plans: true } } }),
  );
  h.write("plan.submitted");
  await h.poll();

  const listed = await h.call("plans.list", {}, ORCH_TERMINAL);

  expect(listed).toMatchObject({
    ok: true,
    value: { plans: [{ state: "snoozed", heldUntil: h.clock.nowMs() + 20 * 60_000 }] },
  });
});

test("an agent sees only its own plans, and an unknown orchestrator is refused", async () => {
  const h = await makePlansHarness();
  h.write("plan.submitted");
  await h.poll();

  const own = await h.call("plans.list", {}, AGENT_TERMINAL);
  const stranger = await h.call("plans.list", { orchestrator: "nobody" }, null);
  const named = await h.call("plans.list", { orchestrator: "billing" }, null);

  expect(own).toMatchObject({ ok: true, value: { plans: [{ title: "Ship it" }] } });
  expect(stranger).toEqual({
    ok: false,
    error: { code: "not_found", message: 'no orchestrator named "nobody"' },
  });
  expect(named).toMatchObject({ ok: true, value: { plans: [{ title: "Ship it" }] } });
});

test("orch show opens a plan event: the plan, the link block, and where it is answered", async () => {
  const h = await makePlansHarness();
  h.write("plan.submitted");
  await h.poll();
  const [event] = h.events.live(null);

  const shown = await h.call("events.show", { id: event?.id ?? "" }, null);

  expect(shown).toMatchObject({
    ok: true,
    value: {
      hint: expect.stringContaining("plan review"),
      event: {
        kind: "plan_review",
        plan: { reviewId: "r1", version: 1, status: "pending" },
        blocks: [{ type: "text" }, { type: "links" }],
      },
    },
  });
});
