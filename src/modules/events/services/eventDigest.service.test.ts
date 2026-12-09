import { describe, expect, test } from "bun:test";

import type { Sqlite } from "@/gateways/sqlite/sqlite.typedefs.ts";
import { makeEventsHarness } from "@/testing/fixtures/events.fixture.ts";

import { EventDigestService } from "./eventDigest.service.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** 2023-11-14 22:13:20 UTC is where the harness clock starts. */
const NEXT_0900 = Date.UTC(2023, 10, 15, 9, 0);

function digestRows(database: Sqlite) {
  return database.query<{ payload: string }>(
    "SELECT payload FROM outbox WHERE channel = 'telegram'",
    [],
  );
}

function rig() {
  const harness = makeEventsHarness();
  return { ...harness, digest: new EventDigestService(harness.ctx) };
}

describe("the daily digest", () => {
  test("a fresh daemon in the evening waits for tomorrow's 09:00 instead of sending at once", async () => {
    const { digest, raise, database } = rig();
    await raise({ priority: 3 });

    await digest.tick();

    expect(digest.nextDueAt()).toBe(NEXT_0900);
    expect(digestRows(database)).toEqual([]);
  });

  test("at the time it logs the day once and the open P3 events go out as one Telegram message", async () => {
    const { digest, raise, database, clock } = rig();
    const first = await raise({ priority: 3, dedupeKey: "a" });
    await raise({ priority: 3, dedupeKey: "b" });
    await raise({ priority: 1, dedupeKey: "c" });
    await digest.tick();

    clock.setNowMs(NEXT_0900);
    await digest.tick();
    await digest.tick();
    const rows = digestRows(database).map((row) => JSON.parse(row.payload));

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: "digest", day: "2023-11-15", total: 2 });
    expect(rows[0].items[0].eventId).toBe(first);
    expect(digest.nextDueAt()).toBe(NEXT_0900 + DAY);
  });

  test("a restart the same day does not send it again; a restart after a missed day sends one", async () => {
    const { digest, raise, database, clock, ctx } = rig();
    await raise({ priority: 3 });
    await digest.tick();
    clock.setNowMs(NEXT_0900);
    await digest.tick();

    clock.setNowMs(NEXT_0900 + 2 * HOUR);
    const restarted = new EventDigestService(ctx);
    await restarted.tick();
    clock.setNowMs(NEXT_0900 + 3 * DAY + 2 * HOUR);
    await restarted.tick();
    await restarted.tick();

    expect(digestRows(database)).toHaveLength(2);
  });

  test("the time is the machine's local one: 09:00 two hours east is 07:00 UTC", async () => {
    const { digest, clock } = rig();
    clock.setUtcOffsetMs(2 * HOUR);

    expect(digest.nextDueAt()).toBe(Date.UTC(2023, 10, 15, 7, 0));
  });
});
