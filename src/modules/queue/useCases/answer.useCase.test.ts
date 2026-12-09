import { expect, test } from "bun:test";

import {
  makeEventsHarness,
  PERSON_TERMINAL,
  recordOf,
} from "@/testing/fixtures/events.fixture.ts";
import { AGENT_TERMINAL, ORCH_TERMINAL } from "@/testing/fixtures/signals.fixture.ts";

test("The user's option answers the question, leaves the agent's hold and queues the delivery", async () => {
  const harness = makeEventsHarness();
  const id = await harness.raise();

  const answered = await harness.call(
    "queue.answer",
    { id, text: "A use sqlite" },
    PERSON_TERMINAL,
  );

  expect(answered).toMatchObject({
    ok: true,
    value: { id, state: "answered" },
  });
  expect(harness.events.byId(id)?.answer).toMatchObject({
    action: "option",
    option: "A",
    text: "use sqlite",
    by: "person",
  });
  expect(harness.agentState()).toBe("working");
  const rows = harness.database.query<{ channel: string; target: string }>(
    "SELECT channel, target FROM outbox",
    [],
  );
  expect(rows).toContainEqual({ channel: "deliver_message", target: "agent:ag-1" });
});

test("free text answers a question; a word that is no option of a go event is refused with the options", async () => {
  const harness = makeEventsHarness();
  const question = await harness.raise();
  const go = await harness.raise({
    kind: "go",
    title: "Merge the stack?",
    blocks: [
      { type: "bullets", items: ["tests green"] },
      { type: "text", text: "Nothing else waits on it." },
      {
        type: "options",
        items: [
          { key: "go", label: "Merge", detail: "ships it" },
          { key: "no", label: "Hold", detail: "waits" },
        ],
      },
    ],
  });

  const text = await harness.call(
    "queue.answer",
    { id: question, text: "use sqlite, we have it" },
    PERSON_TERMINAL,
  );
  const wrong = await harness.call(
    "queue.answer",
    { id: go, text: "maybe" },
    PERSON_TERMINAL,
  );

  expect(text.ok).toBe(true);
  expect(harness.events.byId(question)?.answer).toMatchObject({
    action: "text",
    text: "use sqlite, we have it",
  });
  expect(wrong).toEqual({
    ok: false,
    error: {
      code: "invalid_input",
      message: '"maybe" is not an answer to a go event; answer with go, no',
    },
  });
});

test("a general note is closed by the answer", async () => {
  const harness = makeEventsHarness();
  const id = await harness.raise({
    kind: "general",
    title: "Heads up",
    blocks: [{ type: "text", text: "the cache is warm" }],
  });

  const answered = await harness.call(
    "queue.answer",
    { id, text: "ok" },
    PERSON_TERMINAL,
  );

  expect(answered).toMatchObject({
    ok: true,
    value: { state: "resolved", note: "closed" },
  });
});

test("an orchestrator answers a question for its own agents but not a go", async () => {
  const harness = makeEventsHarness();
  const question = await harness.raise();
  const go = await harness.raise({
    kind: "go",
    title: "Merge?",
    blocks: [
      { type: "bullets", items: ["done"] },
      { type: "text", text: "why" },
      {
        type: "options",
        items: [
          { key: "go", label: "Merge", detail: "ships it" },
          { key: "no", label: "Hold", detail: "waits" },
        ],
      },
    ],
  });

  const allowed = await harness.call(
    "queue.answer",
    { id: question, text: "A" },
    ORCH_TERMINAL,
  );
  const refused = await harness.call(
    "queue.answer",
    { id: go, text: "go" },
    ORCH_TERMINAL,
  );

  expect(allowed.ok).toBe(true);
  expect(harness.events.byId(question)?.answer?.by).toBe("orchestrator");
  expect(refused).toEqual({
    ok: false,
    error: {
      code: "forbidden",
      message:
        "a go event is for the user to answer; an orchestrator cannot answer it for them",
    },
  });
});

test("an agent cannot answer, and an answered event cannot be answered twice", async () => {
  const harness = makeEventsHarness();
  const id = await harness.raise();

  const byAgent = await harness.call("queue.answer", { id, text: "A" }, AGENT_TERMINAL);
  await harness.call("queue.answer", { id, text: "A" }, PERSON_TERMINAL);
  const again = await harness.call("queue.answer", { id, text: "B" }, PERSON_TERMINAL);
  const missing = await harness.call(
    "queue.answer",
    { id: "ev_none", text: "A" },
    PERSON_TERMINAL,
  );

  expect(byAgent.ok ? "" : byAgent.error.code).toBe("forbidden");
  expect(again).toEqual({
    ok: false,
    error: { code: "conflict", message: `event ${id} is already answered` },
  });
  expect(missing.ok ? "" : missing.error.code).toBe("not_found");
});

test("--text takes the words as free text for any kind, even one that starts with an option key", async () => {
  const harness = makeEventsHarness();
  const question = await harness.raise();
  const review = await harness.raise({
    kind: "review",
    title: "Check the page",
    blocks: [
      { type: "text", text: "done" },
      {
        type: "links",
        items: [{ label: "preview", url: "https://x.test", kind: "preview" }],
      },
      { type: "bullets", items: ["open it"] },
      { type: "table", cols: ["a"], rows: [["1"]] },
    ],
  });

  await harness.call(
    "queue.answer",
    { id: question, text: "A bit more research first", free: true },
    PERSON_TERMINAL,
  );
  const onReview = await harness.call(
    "queue.answer",
    { id: review, text: "maybe later", free: true },
    PERSON_TERMINAL,
  );

  expect(harness.events.byId(question)?.answer).toMatchObject({
    action: "text",
    option: null,
    text: "A bit more research first",
  });
  expect(onReview.ok).toBe(true);
  expect(harness.events.byId(review)?.answer).toMatchObject({
    action: "text",
    text: "maybe later",
  });
});

test("--keep-open answers, and the event is handed back to the agent once it is delivered", async () => {
  const harness = makeEventsHarness();
  const id = await harness.raise();

  const answered = await harness.call(
    "queue.answer",
    { id, text: "ideally one number, investigate", free: true, keepOpen: true },
    PERSON_TERMINAL,
  );
  expect(recordOf(answered)).toMatchObject({ state: "answered" });
  expect(String(recordOf(answered)["note"])).toContain("handed back");
  expect(harness.agentState()).toBe("working");

  const waited = await harness.call("events.wait", { id }, AGENT_TERMINAL);

  expect(recordOf(waited)).toMatchObject({ status: "answered", state: "handed_back" });
  expect(String(recordOf(waited)["message"])).toContain("orch_event_update");
  expect(harness.events.byId(id)?.state).toBe("handed_back");
});
