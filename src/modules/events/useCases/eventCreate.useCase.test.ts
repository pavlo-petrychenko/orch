import { expect, test } from "bun:test";

import type { JsonRecord } from "@/core/types/json.typedefs.ts";
import { joinAbs } from "@/core/utils/paths.utils.ts";
import {
  makeEventsHarness,
  PERSON_TERMINAL,
  QUESTION_BLOCKS,
  recordOf,
} from "@/testing/fixtures/events.fixture.ts";
import { AGENT_TERMINAL, ORCH_TERMINAL } from "@/testing/fixtures/signals.fixture.ts";

test("an agent's question is queued, holds the agent in waiting_person and wakes its orchestrator", async () => {
  const harness = makeEventsHarness();

  const id = await harness.raise({ priority: 1 });

  const event = harness.events.byId(id);
  expect(event).toMatchObject({
    kind: "question",
    priority: 1,
    state: "open",
    agentId: "ag-1",
    orchestratorId: "or-1",
    terminalId: AGENT_TERMINAL,
    createdBy: "agent",
  });
  expect(event?.line).toBe(
    "Two stores fit; the migration cannot start before this is decided.",
  );
  expect(harness.agentState()).toBe("waiting_person");
  expect(harness.wakes().join("\n")).toContain("waiting_person");
});

test("the answer says what to do next and names the wait tool", async () => {
  const harness = makeEventsHarness();

  const created = await harness.call(
    "events.create",
    { kind: "question", title: "Which database?", blocks: QUESTION_BLOCKS },
    AGENT_TERMINAL,
  );

  expect(created).toMatchObject({
    ok: true,
    value: { kind: "question", priority: 2, state: "open", deduped: false },
  });
  expect(JSON.stringify(created)).toContain("orch_event_wait");
});

test("a kind without its required blocks is refused with what is missing", async () => {
  const harness = makeEventsHarness();

  const created = await harness.call(
    "events.create",
    { kind: "question", title: "Which database?", blocks: QUESTION_BLOCKS.slice(0, 1) },
    AGENT_TERMINAL,
  );

  expect(created.ok).toBe(false);
  expect(created.ok ? "" : created.error.code).toBe("invalid_input");
  expect(created.ok ? "" : created.error.message).toContain(
    'a "question" event needs text + options; missing: options (you gave: text).',
  );
});

function withImage(imageId: string): JsonRecord {
  return {
    kind: "question",
    title: "Which database?",
    blocks: [...QUESTION_BLOCKS, { type: "image", imageId, caption: "the two designs" }],
  };
}

test("an image block must name a file in the store", async () => {
  const harness = makeEventsHarness();

  const missing = await harness.call(
    "events.create",
    withImage("0123456789abcdef.png"),
    AGENT_TERMINAL,
  );
  await harness.ctx.gateways.fs.writeFile(
    joinAbs(harness.ctx.paths.images, "0123456789abcdef.png"),
    "png",
  );
  const present = await harness.call(
    "events.create",
    withImage("0123456789abcdef.png"),
    AGENT_TERMINAL,
  );

  expect(missing.ok ? "" : missing.error.message).toContain(
    "image 0123456789abcdef.png is not in the store",
  );
  expect(present.ok).toBe(true);
});

test("the same dedupe key returns the live event instead of a second one", async () => {
  const harness = makeEventsHarness();

  const first = await harness.raise({ dedupeKey: "db-choice" });
  const again = await harness.call(
    "events.create",
    {
      kind: "question",
      title: "Which database?",
      blocks: QUESTION_BLOCKS,
      dedupeKey: "db-choice",
    },
    AGENT_TERMINAL,
  );

  expect(again).toMatchObject({ ok: true, value: { id: first, deduped: true } });
});

test("an fyi and a general note do not hold the agent", async () => {
  const harness = makeEventsHarness();

  await harness.raise({
    kind: "fyi",
    title: "Deployed",
    blocks: [{ type: "text", text: "done" }],
  });
  await harness.raise({
    kind: "general",
    title: "Note",
    blocks: [{ type: "text", text: "FYI" }],
  });

  expect(harness.agentState()).not.toBe("waiting_person");
});

test("an orchestrator raises events for itself, with no agent", async () => {
  const harness = makeEventsHarness();

  const created = await harness.call(
    "events.create",
    { kind: "question", title: "Merge order?", blocks: QUESTION_BLOCKS },
    ORCH_TERMINAL,
  );

  expect(harness.events.byId(String(recordOf(created)["id"]))).toMatchObject({
    agentId: null,
    orchestratorId: "or-1",
    createdBy: "orchestrator",
  });
});

test("a terminal orch does not supervise cannot raise events", async () => {
  const harness = makeEventsHarness();

  const fromPerson = await harness.call(
    "events.create",
    { kind: "question", title: "x", blocks: QUESTION_BLOCKS },
    PERSON_TERMINAL,
  );
  const fromStranger = await harness.call(
    "events.create",
    { kind: "question", title: "x", blocks: QUESTION_BLOCKS },
    "t-stranger",
  );

  expect(fromPerson.ok ? "" : fromPerson.error.code).toBe("forbidden");
  expect(fromStranger.ok ? "" : fromStranger.error.message).toContain(
    "orch_event_create is for agents and orchestrators orch supervises; terminal t-stranger is not one",
  );
});

test("permission and plan_review events cannot be raised by a tool call", async () => {
  const harness = makeEventsHarness();

  const created = await harness.call(
    "events.create",
    { kind: "permission", title: "x", blocks: [{ type: "code", text: "ls" }] },
    AGENT_TERMINAL,
  );

  expect(created.ok).toBe(false);
});
