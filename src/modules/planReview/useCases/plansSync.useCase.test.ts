import { expect, test } from "bun:test";

import { makePlansHarness } from "@/testing/fixtures/plans.fixture.ts";

test("a sync reports what the server's list added to the queue", async () => {
  const h = await makePlansHarness();
  h.review({ version: 1 });
  h.review({ version: 2 });

  const synced = await h.call("plans.sync", {}, null);

  expect(synced).toMatchObject({
    ok: true,
    value: {
      dryRun: false,
      terminals: 2,
      problem: null,
      rows: [{ planId: "p-aaaaaa", version: 2, status: "pending", action: "open" }],
      ignored: [],
    },
  });
});

test("a dry run lists the plans it ignores with the reason, and changes nothing", async () => {
  const h = await makePlansHarness();
  h.review({ projectKey: "repo.p-bbbbbb", version: 1 });
  h.review({ projectKey: "repo.p-aaaaaa", version: 1 });

  const synced = await h.call("plans.sync", { dryRun: true }, null);

  expect(synced).toMatchObject({
    ok: true,
    value: {
      dryRun: true,
      rows: [{ planId: "p-aaaaaa", action: "open", eventId: null }],
      ignored: [{ planId: "p-bbbbbb", reason: expect.stringContaining("p-aaaaaa v1") }],
    },
  });
  expect(h.open()).toEqual([]);
});

test("a server that is down is a result with the reason, not an error", async () => {
  const h = await makePlansHarness();
  h.api.failWith({ kind: "unavailable", message: "plan review is not running" });

  const synced = await h.call("plans.sync", {}, null);

  expect(synced).toMatchObject({
    ok: true,
    value: { rows: [], problem: "plan review is not running" },
  });
});
