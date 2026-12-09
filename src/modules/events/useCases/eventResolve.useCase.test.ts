import { expect, test } from "bun:test";

import { makeEventsHarness, PERSON_TERMINAL } from "@/testing/fixtures/events.fixture.ts";
import { AGENT_TERMINAL, ORCH_TERMINAL } from "@/testing/fixtures/signals.fixture.ts";

test("the agent closes its own event with a reason and is free to work again", async () => {
  const harness = makeEventsHarness();
  const id = await harness.raise();

  const resolved = await harness.call(
    "events.resolve",
    { id, reason: "found the answer in the docs" },
    AGENT_TERMINAL,
  );

  expect(resolved).toEqual({
    ok: true,
    value: { id, state: "resolved", by: "agent", reason: "found the answer in the docs" },
  });
  expect(harness.agentState()).toBe("working");
});

test("The user and the orchestrator close events too, and closing twice is not an error", async () => {
  const harness = makeEventsHarness();
  const first = await harness.raise();
  const second = await harness.raise({ dedupeKey: "other" });

  const byPerson = await harness.call("events.resolve", { id: first }, PERSON_TERMINAL);
  const byOrchestrator = await harness.call(
    "events.resolve",
    { id: second },
    ORCH_TERMINAL,
  );
  const again = await harness.call(
    "events.resolve",
    { id: first, reason: "late" },
    PERSON_TERMINAL,
  );

  expect(byPerson).toMatchObject({
    ok: true,
    value: { by: "person", reason: "resolved" },
  });
  expect(byOrchestrator).toMatchObject({ ok: true, value: { by: "orchestrator" } });
  expect(again).toMatchObject({ ok: true, value: { state: "resolved", by: "person" } });
});

test("an agent cannot close another agent's event, and a missing event is not found", async () => {
  const harness = makeEventsHarness();
  const id = await harness.raise();
  harness.database.exec("UPDATE queue_events SET agent_id = 'ag-other'");

  const foreign = await harness.call("events.resolve", { id }, AGENT_TERMINAL);
  const missing = await harness.call("events.resolve", { id: "ev_none" }, AGENT_TERMINAL);

  expect(foreign).toEqual({
    ok: false,
    error: { code: "forbidden", message: `event ${id} is not yours` },
  });
  expect(missing.ok ? "" : missing.error.code).toBe("not_found");
});
