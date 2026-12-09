import { expect, test } from "bun:test";

import { formatWakeMe, wakeMeArgs } from "./wakeMe.formatter.ts";

test("reads --in, --at, --reason and --orchestrator; --reason is required", () => {
  expect(wakeMeArgs(["--in", "3s", "--reason", "test"])).toEqual({
    ok: true,
    value: { reason: "test", in: "3s" },
  });
  expect(
    wakeMeArgs([
      "--at",
      "2026-01-01T00:00:00Z",
      "--reason",
      "r",
      "--orchestrator",
      "billing",
    ]),
  ).toEqual({
    ok: true,
    value: { reason: "r", at: "2026-01-01T00:00:00Z", orchestrator: "billing" },
  });
  expect(wakeMeArgs(["--in", "3s"]).ok).toBe(false);
});

test("says when the timer fires and for whom", () => {
  expect(
    formatWakeMe({ timerId: "tm-1-0", dueAt: 0, inMs: 3000, orchestrator: null }),
  ).toEqual([
    "timer tm-1-0 fires in 3s (1970-01-01T00:00:00.000Z) for no orchestrator (log only)",
  ]);
  expect(
    formatWakeMe({ timerId: "tm-1-0", dueAt: 0, inMs: 0, orchestrator: "billing" })[0],
  ).toContain("for orchestrator billing");
});
