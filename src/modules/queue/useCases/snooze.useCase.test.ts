import { expect, test } from "bun:test";

import { makeEventsHarness, PERSON_TERMINAL } from "@/testing/fixtures/events.fixture.ts";

test("snooze moves the event out of the pings and refuses silly durations", async () => {
  const harness = makeEventsHarness();
  const id = await harness.raise();

  const snoozed = await harness.call(
    "queue.snooze",
    { id, forMs: 7_200_000 },
    PERSON_TERMINAL,
  );
  const tooShort = await harness.call(
    "queue.snooze",
    { id, forMs: 1000 },
    PERSON_TERMINAL,
  );
  const tooLong = await harness.call(
    "queue.snooze",
    { id, forMs: 30 * 86_400_000 },
    PERSON_TERMINAL,
  );

  expect(snoozed).toMatchObject({
    ok: true,
    value: { id, state: "snoozed", note: "snoozed for 2h 0m" },
  });
  expect(harness.events.byId(id)?.snoozedUntil).toBe(harness.clock.nowMs() + 7_200_000);
  expect(tooShort.ok ? "" : tooShort.error.message).toBe(
    "snooze for between 1 minute and 14 days",
  );
  expect(tooLong.ok).toBe(false);
});
