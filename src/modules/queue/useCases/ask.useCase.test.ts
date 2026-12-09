import { expect, test } from "bun:test";

import {
  makeEventsHarness,
  PERSON_TERMINAL,
  recordOf,
} from "@/testing/fixtures/events.fixture.ts";
import { AGENT_TERMINAL, ORCH_TERMINAL } from "@/testing/fixtures/signals.fixture.ts";

test("The user's question goes to the agent and the event stays open", async () => {
  const harness = makeEventsHarness();
  const id = await harness.raise();

  const asked = await harness.call(
    "queue.ask",
    { id, text: "what does B cost?" },
    PERSON_TERMINAL,
  );

  expect(asked).toMatchObject({
    ok: true,
    value: { id, state: "open", note: "asked the agent (m1); the event stays open" },
  });
  expect(harness.events.byId(id)?.asks).toMatchObject([
    {
      id: "m1",
      from: "person",
      to: "agent",
      text: "what does B cost?",
      deliveredAt: null,
    },
  ]);
  expect(harness.agentState()).toBe("waiting_person");
});

test("an orchestrator's own event, with no agent, is asked of the orchestrator", async () => {
  const harness = makeEventsHarness();
  const created = await harness.call(
    "events.create",
    {
      kind: "question",
      title: "Merge order?",
      blocks: [
        { type: "text", text: "two PRs touch the same file" },
        {
          type: "options",
          items: [
            { key: "A", label: "first", detail: "x" },
            { key: "B", label: "second", detail: "y" },
          ],
        },
      ],
    },
    ORCH_TERMINAL,
  );
  const id = String(recordOf(created)["id"]);

  const byPerson = await harness.call("queue.ask", { id, text: "why?" }, PERSON_TERMINAL);
  const byItself = await harness.call("queue.ask", { id, text: "why?" }, ORCH_TERMINAL);

  expect(byPerson.ok ? byPerson.value : "").toMatchObject({
    note: "asked the orchestrator (m1); the event stays open",
  });
  expect(byItself.ok ? "" : byItself.error.message).toContain(
    "there is no one else to ask",
  );
});

test("an agent cannot ask on an event, and a closed event takes no question", async () => {
  const harness = makeEventsHarness();
  const id = await harness.raise();
  await harness.call("events.resolve", { id }, PERSON_TERMINAL);

  const byAgent = await harness.call("queue.ask", { id, text: "x" }, AGENT_TERMINAL);
  const late = await harness.call("queue.ask", { id, text: "x" }, PERSON_TERMINAL);

  expect(byAgent.ok ? "" : byAgent.error.code).toBe("forbidden");
  expect(late.ok ? "" : late.error.message).toBe(`event ${id} is already resolved`);
});

test("--hand-back asks and takes the event out of the user's queue; a re-ask brings it back", async () => {
  const harness = makeEventsHarness();
  const id = await harness.raise();
  expect(harness.agentState()).toBe("waiting_person");

  const asked = await harness.call(
    "queue.ask",
    { id, text: "investigate what we can do", handBack: true },
    PERSON_TERMINAL,
  );

  expect(recordOf(asked)).toMatchObject({ state: "handed_back" });
  expect(harness.events.byId(id)?.asks).toHaveLength(1);
  expect(harness.agentState()).toBe("working");

  const waited = await harness.call("events.wait", { id }, AGENT_TERMINAL);
  expect(recordOf(waited)).toMatchObject({ status: "ask", state: "handed_back" });
  expect(String(recordOf(waited)["message"])).toContain("needs work first");

  const again = await harness.call("events.wait", { id }, AGENT_TERMINAL);
  expect(recordOf(again)).toMatchObject({ status: "handed_back" });

  const reasked = await harness.call(
    "events.update",
    { id, title: "One line for both markets?" },
    AGENT_TERMINAL,
  );
  expect(recordOf(reasked)).toMatchObject({ state: "open" });
  expect(harness.agentState()).toBe("waiting_person");
});

test("--hand-back is refused on an answered event, before anything is asked", async () => {
  const harness = makeEventsHarness();
  const id = await harness.raise();
  await harness.call("queue.answer", { id, text: "A" }, PERSON_TERMINAL);

  const refused = await harness.call(
    "queue.ask",
    { id, text: "look again", handBack: true },
    PERSON_TERMINAL,
  );

  expect(refused.ok ? null : refused.error.code).toBe("conflict");
  expect(harness.events.byId(id)?.asks).toEqual([]);
});
