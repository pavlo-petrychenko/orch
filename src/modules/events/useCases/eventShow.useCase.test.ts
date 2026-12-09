import { expect, test } from "bun:test";

import {
  makeEventsHarness,
  PERSON_TERMINAL,
  recordOf,
} from "@/testing/fixtures/events.fixture.ts";
import { AGENT_TERMINAL } from "@/testing/fixtures/signals.fixture.ts";

test("show returns the whole event, who raised it, and how to answer", async () => {
  const harness = makeEventsHarness();
  const id = await harness.raise({ priority: 1 });
  await harness.call("queue.ask", { id, text: "what does B cost?" }, PERSON_TERMINAL);

  const shown = await harness.call("events.show", { id }, PERSON_TERMINAL);

  const value = recordOf(shown);
  expect(value["hint"]).toBe(`answer with: orch answer ${id} A|B|free text`);
  expect(value["imagesDir"]).toBe(harness.ctx.paths.images);
  expect(value["event"]).toMatchObject({
    id,
    kind: "question",
    priority: 1,
    orchestrator: "billing",
    agent: "lane",
    asks: [{ id: "m1", from: "person", to: "agent", text: "what does B cost?" }],
  });
});

test("an agent opens its own events and nobody else's", async () => {
  const harness = makeEventsHarness();
  const id = await harness.raise();
  harness.database.exec("UPDATE queue_events SET agent_id = 'ag-other'");

  const foreign = await harness.call("events.show", { id }, AGENT_TERMINAL);
  const missing = await harness.call("events.show", { id: "ev_none" }, PERSON_TERMINAL);

  expect(foreign.ok ? "" : foreign.error.code).toBe("forbidden");
  expect(missing).toEqual({
    ok: false,
    error: { code: "not_found", message: "no event ev_none; orch queue lists them" },
  });
});
