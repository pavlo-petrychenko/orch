import { expect, test } from "bun:test";

import {
  makeEventsHarness,
  PERSON_TERMINAL,
  recordOf,
} from "@/testing/fixtures/events.fixture.ts";
import { AGENT_TERMINAL } from "@/testing/fixtures/signals.fixture.ts";

test("the agent's reply goes on the thread, addressed to the user, and the event stays open", async () => {
  const harness = makeEventsHarness();
  const id = await harness.raise();
  await harness.call("queue.ask", { id, text: "what does B cost?" }, PERSON_TERMINAL);

  const replied = await harness.call(
    "events.ask_reply",
    { id, text: "one more service, about 20 MB" },
    AGENT_TERMINAL,
  );

  expect(replied).toMatchObject({ ok: true, value: { id, askId: "m2" } });
  expect(harness.events.byId(id)).toMatchObject({
    state: "open",
    asks: [
      { id: "m1", from: "person", to: "agent" },
      { id: "m2", from: "agent", to: "person", text: "one more service, about 20 MB" },
    ],
  });
});

test("a reply with nothing asked, from another agent, or on a closed event is refused", async () => {
  const harness = makeEventsHarness();
  const id = await harness.raise();

  const nothingAsked = await harness.call(
    "events.ask_reply",
    { id, text: "hi" },
    AGENT_TERMINAL,
  );
  const byPerson = await harness.call(
    "events.ask_reply",
    { id, text: "hi" },
    PERSON_TERMINAL,
  );
  await harness.call("queue.ask", { id, text: "why?" }, PERSON_TERMINAL);
  await harness.call("events.resolve", { id }, PERSON_TERMINAL);
  const closed = await harness.call(
    "events.ask_reply",
    { id, text: "because" },
    AGENT_TERMINAL,
  );

  expect(nothingAsked).toEqual({
    ok: false,
    error: {
      code: "conflict",
      message: `nobody asked anything on event ${id}; there is nothing to reply to`,
    },
  });
  expect(byPerson.ok ? "" : byPerson.error.code).toBe("forbidden");
  expect(closed.ok ? "" : closed.error.message).toBe(`event ${id} is already resolved`);
});

test("a reply with working takes the question as work: the event is handed back to the agent", async () => {
  const harness = makeEventsHarness();
  const id = await harness.raise();
  await harness.call("queue.ask", { id, text: "one number for both?" }, PERSON_TERMINAL);

  const replied = await harness.call(
    "events.ask_reply",
    { id, text: "Looking into it", working: true },
    AGENT_TERMINAL,
  );

  expect(recordOf(replied)["note"]).toContain("handed back to you");
  expect(harness.events.byId(id)?.state).toBe("handed_back");
  expect(harness.agentState()).toBe("working");
});
