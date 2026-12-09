import { expect, test } from "bun:test";

import {
  makeEventsHarness,
  PERSON_TERMINAL,
  recordOf,
} from "@/testing/fixtures/events.fixture.ts";
import { AGENT_TERMINAL } from "@/testing/fixtures/signals.fixture.ts";

const settle = () => Bun.sleep(0);

test("an answer that is already there comes back at once, and counts as delivered by the wait", async () => {
  const harness = makeEventsHarness();
  const id = await harness.raise();
  await harness.call("queue.answer", { id, text: "A use sqlite" }, PERSON_TERMINAL);

  const waited = await harness.call("events.wait", { id }, AGENT_TERMINAL);

  expect(recordOf(waited)).toMatchObject({
    id,
    status: "answered",
    answer: { action: "option", option: "A", text: "use sqlite", by: "person" },
    message: `orch: the user answered event ${id} ("Which database?"): chose A (SQLite): use sqlite. Carry on from there.`,
  });
  expect(harness.events.byId(id)?.answer).toMatchObject({ via: "wait" });
  expect(harness.events.byId(id)?.answer?.deliveredAt).not.toBeNull();
});

test("a wait that is blocked ends the moment the user answers, not at the next poll", async () => {
  const harness = makeEventsHarness();
  const id = await harness.raise();

  const waiting = harness.call("events.wait", { id, timeout: 600 }, AGENT_TERMINAL);
  await settle();
  const sleepingBefore = harness.clock.sleeping();
  await harness.call("queue.answer", { id, text: "B" }, PERSON_TERMINAL);
  const waited = await waiting;

  expect(sleepingBefore).toBe(1);
  expect(recordOf(waited)).toMatchObject({ status: "answered", answer: { option: "B" } });
  expect(harness.clock.sleeping()).toBe(0);
});

test("a wait with no answer ends at its timeout and says the event stays open", async () => {
  const harness = makeEventsHarness();
  const id = await harness.raise();

  const waiting = harness.call("events.wait", { id, timeout: 45 }, AGENT_TERMINAL);
  await settle();
  harness.clock.advanceMs(30_000);
  await settle();
  harness.clock.advanceMs(15_000);
  const waited = await waiting;

  expect(recordOf(waited)).toMatchObject({
    id,
    status: "timeout",
    state: "open",
    answer: null,
  });
  expect(recordOf(waited)["message"]).toContain("stays open");
});

test("the wait is capped by the configured maximum", async () => {
  const harness = makeEventsHarness();
  const id = await harness.raise();

  const waiting = harness.call("events.wait", { id, timeout: 99_999 }, AGENT_TERMINAL);
  await settle();
  harness.clock.advanceMs(harness.ctx.config.events.waitMaxS * 1000);
  await settle();
  const waited = await waiting;

  expect(recordOf(waited)["status"]).toBe("timeout");
});

test("a question from the user ends the wait so the agent can reply, once, and the event stays open", async () => {
  const harness = makeEventsHarness();
  const id = await harness.raise();

  const waiting = harness.call("events.wait", { id, timeout: 600 }, AGENT_TERMINAL);
  await settle();
  await harness.call("queue.ask", { id, text: "what does B cost?" }, PERSON_TERMINAL);
  const waited = await waiting;
  const again = harness.call("events.wait", { id, timeout: 20 }, AGENT_TERMINAL);
  await settle();
  harness.clock.advanceMs(20_000);

  expect(recordOf(waited)).toMatchObject({
    status: "ask",
    state: "open",
    asks: [{ id: "m1", text: "what does B cost?" }],
  });
  expect(recordOf(waited)["message"]).toContain("the user asks on event");
  expect(recordOf(await again)["status"]).toBe("timeout");
});

test("an event closed from outside ends the wait with the reason", async () => {
  const harness = makeEventsHarness();
  const id = await harness.raise();

  const waiting = harness.call("events.wait", { id, timeout: 600 }, AGENT_TERMINAL);
  await settle();
  await harness.call(
    "events.resolve",
    { id, reason: "answered in chat" },
    PERSON_TERMINAL,
  );
  const waited = await waiting;

  expect(recordOf(waited)).toMatchObject({ status: "resolved", state: "resolved" });
  expect(recordOf(waited)["message"]).toContain("resolved by person: answered in chat");
});

test("only the raiser waits on an event", async () => {
  const harness = makeEventsHarness();
  const id = await harness.raise();

  const byPerson = await harness.call("events.wait", { id }, PERSON_TERMINAL);
  const missing = await harness.call("events.wait", { id: "ev_none" }, AGENT_TERMINAL);

  expect(byPerson.ok ? "" : byPerson.error.code).toBe("forbidden");
  expect(missing.ok ? "" : missing.error.code).toBe("not_found");
});
