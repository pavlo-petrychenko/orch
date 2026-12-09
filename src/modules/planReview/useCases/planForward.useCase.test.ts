import { expect, test } from "bun:test";

import { recordOf } from "@/testing/fixtures/events.fixture.ts";
import { configFrom } from "@/testing/fixtures/journal.fixture.ts";
import { makePlansHarness } from "@/testing/fixtures/plans.fixture.ts";
import { AGENT_TERMINAL, ORCH_TERMINAL } from "@/testing/fixtures/signals.fixture.ts";

const HOLDING = configFrom({ orchestrators: { billing: { review_plans: true } } });

async function heldPlan() {
  const h = await makePlansHarness(HOLDING);
  h.write("plan.submitted");
  await h.poll();
  const [event] = h.events.live(null);
  if (event === undefined) throw new Error("the plan was not raised");
  return { h, id: event.id };
}

test("the orchestrator forwards a held plan, and the user is asked from then on", async () => {
  const { h, id } = await heldPlan();

  const forwarded = await h.call("plans.forward", { id }, ORCH_TERMINAL);

  expect(forwarded).toEqual({
    ok: true,
    value: { id, state: "open", note: "sent to the user" },
  });
  expect(h.events.byId(id)?.state).toBe("open");
});

test("The user may forward it too, to skip the wait", async () => {
  const { h, id } = await heldPlan();

  const forwarded = await h.call("plans.forward", { id }, null);

  expect(forwarded).toMatchObject({ ok: true, value: { state: "open" } });
});

test("a plan that is not held, an event that is not a plan, and an agent are refused", async () => {
  const h = await makePlansHarness();
  h.write("plan.submitted");
  await h.poll();
  const [plan] = h.events.live(null);
  const note = await h.call(
    "events.create",
    { kind: "general", title: "Note", blocks: [{ type: "text", text: "hi" }] },
    AGENT_TERMINAL,
  );

  const open = await h.call("plans.forward", { id: plan?.id ?? "" }, ORCH_TERMINAL);
  const notAPlan = await h.call(
    "plans.forward",
    { id: String(recordOf(note)["id"]) },
    ORCH_TERMINAL,
  );
  const byAgent = await h.call("plans.forward", { id: plan?.id ?? "" }, AGENT_TERMINAL);

  expect(open).toMatchObject({ ok: false, error: { code: "conflict" } });
  expect(notAPlan).toMatchObject({ ok: false, error: { code: "conflict" } });
  expect(byAgent).toMatchObject({ ok: false, error: { code: "forbidden" } });
});
