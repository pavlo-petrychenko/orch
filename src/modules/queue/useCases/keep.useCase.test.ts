import { expect, test } from "bun:test";

import { makeEventsHarness, PERSON_TERMINAL } from "@/testing/fixtures/events.fixture.ts";

test("keep keeps a stale event and refuses one that is not stale", async () => {
  const harness = makeEventsHarness();
  const id = await harness.raise();

  const early = await harness.call("queue.keep", { id }, PERSON_TERMINAL);
  harness.clock.advanceMs(72 * 3_600_000 + 1000);
  await harness.call("events.list", {}, PERSON_TERMINAL);
  const stale = harness.events.byId(id)?.state;
  const kept = await harness.call("queue.keep", { id }, PERSON_TERMINAL);

  expect(early).toEqual({
    ok: false,
    error: {
      code: "conflict",
      message: `event ${id} is open, not stale; there is nothing to keep`,
    },
  });
  expect(stale).toBe("stale");
  expect(kept).toMatchObject({
    ok: true,
    value: { id, state: "open", note: "kept: it is not removed" },
  });
});
