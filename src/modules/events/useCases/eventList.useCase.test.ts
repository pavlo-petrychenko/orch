import { expect, test } from "bun:test";

import { EventListOutputSchema } from "@/modules/events/schemas/eventList.schema.ts";
import {
  makeEventsHarness,
  PERSON_TERMINAL,
  recordOf,
} from "@/testing/fixtures/events.fixture.ts";
import { AGENT_TERMINAL } from "@/testing/fixtures/signals.fixture.ts";

function ids(result: Parameters<typeof recordOf>[0]): readonly string[] {
  return EventListOutputSchema.parse(recordOf(result)).events.map((event) => event.id);
}

test("the queue lists priority first, then the oldest", async () => {
  const harness = makeEventsHarness();
  const old = await harness.raise({ priority: 2, dedupeKey: "a" });
  harness.clock.advanceMs(60_000);
  const urgent = await harness.raise({ priority: 1, dedupeKey: "b" });
  harness.clock.advanceMs(60_000);
  const newer = await harness.raise({ priority: 2, dedupeKey: "c" });

  const listed = await harness.call("events.list", {}, PERSON_TERMINAL);

  expect(ids(listed)).toEqual([urgent, old, newer]);
  expect(recordOf(listed)["now"]).toBe(harness.clock.nowMs());
});

test("an agent sees only its own events, an orchestrator filter must exist", async () => {
  const harness = makeEventsHarness();
  const mine = await harness.raise();
  harness.database.exec(
    `INSERT INTO queue_events (id, kind, priority, title, line, blocks, orch_id, agent_id, terminal_id, created_by, state, version, touched_at, created_at, updated_at)
     VALUES ('ev_other', 'general', 3, 'x', '', '[]', 'or-1', 'ag-other', 't-x', 'agent', 'open', 1, 1, 1, 1)`,
  );

  const asAgent = await harness.call("events.list", {}, AGENT_TERMINAL);
  const asPerson = await harness.call("events.list", {}, PERSON_TERMINAL);
  const named = await harness.call(
    "events.list",
    { orchestrator: "billing" },
    PERSON_TERMINAL,
  );
  const unknown = await harness.call(
    "events.list",
    { orchestrator: "nope" },
    PERSON_TERMINAL,
  );

  expect(ids(asAgent)).toEqual([mine]);
  expect(ids(asPerson)).toContain("ev_other");
  expect(ids(named)).toContain(mine);
  expect(unknown).toEqual({
    ok: false,
    error: { code: "not_found", message: 'no orchestrator named "nope"' },
  });
});

test("--all adds what finished in the last day", async () => {
  const harness = makeEventsHarness();
  const done = await harness.raise({ dedupeKey: "a" });
  await harness.call("events.resolve", { id: done }, PERSON_TERMINAL);
  const open = await harness.raise({ dedupeKey: "b" });

  const live = await harness.call("events.list", {}, PERSON_TERMINAL);
  const all = await harness.call("events.list", { all: true }, PERSON_TERMINAL);

  expect(ids(live)).toEqual([open]);
  expect(ids(all)).toEqual([open, done]);
});
