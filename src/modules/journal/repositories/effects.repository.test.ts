import { expect, test } from "bun:test";

import { makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";

import { EffectsRepository } from "./effects.repository.ts";

test("a timer row stores the event to append; an outbox row is deduplicated by its id", () => {
  const { ctx, database } = makeJournalHarness();
  const effects = new EffectsRepository(ctx);

  effects.insertTimer("tm-1-0", {
    kind: "timer",
    timerKind: "wake.chain",
    dueAt: 50,
    entity: "chain:o1",
    entityVersion: 2,
    event: { type: "WakeChainDue", orchestratorId: "o1" },
  });
  effects.insertOutbox("ob-1-1", {
    kind: "outbox",
    channel: "telegram",
    target: "default",
    payload: { a: 1 },
    nextAt: 60,
  });

  expect(
    database.query("SELECT id, due_at, kind, entity_version, payload FROM timers", []),
  ).toEqual([
    {
      id: "tm-1-0",
      due_at: 50,
      kind: "wake.chain",
      entity_version: 2,
      payload: '{"type":"WakeChainDue","orchestratorId":"o1"}',
    },
  ]);
  expect(database.query("SELECT dedup_key, next_at, attempts FROM outbox", [])).toEqual([
    { dedup_key: "ob-1-1", next_at: 60, attempts: 0 },
  ]);
});
