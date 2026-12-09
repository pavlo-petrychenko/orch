import { describe, expect, test } from "bun:test";

import type {
  ChannelOutcome,
  ChannelResult,
  OutboxRow,
} from "@/modules/outbox/types/outbox.typedefs.ts";
import {
  configFrom,
  makeJournalHarness,
  T0,
} from "@/testing/fixtures/journal.fixture.ts";

import { DispatcherService } from "./dispatcher.service.ts";

const INSERT =
  "INSERT INTO outbox (id, channel, target, payload, dedup_key, next_at) VALUES (?, ?, ?, '{}', ?, ?)";

function setup(outcomes: readonly ChannelResult[]) {
  const harness = makeJournalHarness(configFrom({ outbox: { backoff_s: [5, 30] } }));
  const delivered: (readonly string[])[] = [];
  let index = 0;
  const handler = {
    deliver: (rows: readonly OutboxRow[]) => {
      delivered.push(rows.map((row) => row.id));
      const outcome = outcomes[index] ?? { kind: "sent" };
      index += 1;
      return Promise.resolve(outcome);
    },
  };
  const dispatcher = new DispatcherService(harness.ctx).use(new Map([["wake", handler]]));
  const row = (id: string) =>
    harness.database.query<{
      attempts: number;
      next_at: number;
      sent_at: number | null;
      failed_at: number | null;
    }>("SELECT attempts, next_at, sent_at, failed_at FROM outbox WHERE id = ?", [id])[0];
  return { ...harness, dispatcher, delivered, row };
}

describe("DispatcherService", () => {
  test("groups due rows by channel and target; a channel with no handler waits", async () => {
    const { database, dispatcher, delivered, row } = setup([]);
    database.run(INSERT, ["a", "wake", "o1", "a", T0]);
    database.run(INSERT, ["b", "wake", "o1", "b", T0]);
    database.run(INSERT, ["c", "wake", "o2", "c", T0]);
    database.run(INSERT, ["d", "telegram", "x", "d", T0]);

    expect(await dispatcher.dispatchDue()).toBe(3);
    expect(delivered).toEqual([["a", "b"], ["c"]]);
    expect(row("a")?.sent_at).toBe(T0);
    expect(row("d")?.sent_at).toBeNull();
  });

  test("an each result gives every row of the group its own outcome", async () => {
    const { database, dispatcher, row } = setup([
      {
        kind: "each",
        outcomes: [
          { kind: "sent" },
          { kind: "defer", untilMs: T0 + 5000 },
          { kind: "drop", reason: "answered" },
        ],
      },
    ]);
    database.run(INSERT, ["a", "wake", "o1", "a", T0]);
    database.run(INSERT, ["b", "wake", "o1", "b", T0]);
    database.run(INSERT, ["c", "wake", "o1", "c", T0]);

    await dispatcher.dispatchDue();

    expect(row("a")?.sent_at).toBe(T0);
    expect(row("b")).toMatchObject({ sent_at: null, next_at: T0 + 5000 });
    expect(
      database.query<{ dropped_at: number | null; last_error: string | null }>(
        "SELECT dropped_at, last_error FROM outbox WHERE id = 'c'",
        [],
      )[0],
    ).toEqual({ dropped_at: T0, last_error: "answered" });
  });

  test("a retry backs off along the schedule, at least until notBefore, then fails", async () => {
    const retry: ChannelOutcome = { kind: "retry", error: "down", notBeforeMs: null };
    const { database, dispatcher, clock, row, logger } = setup([
      retry,
      { kind: "retry", error: "429", notBeforeMs: T0 + 60_000 },
      retry,
    ]);
    database.run(INSERT, ["a", "wake", "o1", "a", T0]);

    await dispatcher.tick();
    expect(row("a")).toMatchObject({ attempts: 1, next_at: T0 + 5000 });
    clock.advanceMs(5000);
    await dispatcher.dispatchDue();
    expect(row("a")).toMatchObject({ attempts: 2, next_at: T0 + 60_000 });
    clock.advanceMs(55_000);
    await dispatcher.dispatchDue();

    expect(row("a")).toMatchObject({ attempts: 3, failed_at: T0 + 60_000 });
    expect(logger.entries.at(-1)?.message).toBe(
      "outbox a (wake) gave up after 3 attempts: down",
    );
    expect(dispatcher.nextDueAt()).toBeNull();
  });

  test("defer, drop, fail and a throwing handler", async () => {
    const { database, dispatcher, row } = setup([
      { kind: "defer", untilMs: T0 + 7000 },
      { kind: "drop", reason: "acked" },
      { kind: "fail", error: "no chat" },
    ]);
    for (const id of ["a", "b", "c"]) database.run(INSERT, [id, "wake", id, id, T0]);

    await dispatcher.dispatchDue();

    expect([row("a"), row("b")?.sent_at, row("c")?.failed_at]).toEqual([
      { attempts: 0, next_at: T0 + 7000, sent_at: null, failed_at: null },
      null,
      T0,
    ]);
  });

  test("a handler that throws counts as a retry", async () => {
    const harness = makeJournalHarness();
    const dispatcher = new DispatcherService(harness.ctx).use(
      new Map([["wake", { deliver: () => Promise.reject(new Error("socket gone")) }]]),
    );
    harness.database.run(INSERT, ["a", "wake", "o1", "a", T0]);

    await dispatcher.dispatchDue();

    expect(harness.database.query("SELECT attempts, last_error FROM outbox", [])).toEqual(
      [{ attempts: 1, last_error: "socket gone" }],
    );
  });
});
