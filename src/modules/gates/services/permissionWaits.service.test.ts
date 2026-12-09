import { expect, test } from "bun:test";

import { makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";

import { PermissionWaitsService } from "./permissionWaits.service.ts";

test("one wait per terminal, ended only by the one that began it", () => {
  const waits = new PermissionWaitsService(makeJournalHarness().ctx);

  waits.begin("t1", { eventId: "ev1", toolName: "Bash" });
  waits.begin("t1", { eventId: "ev2", toolName: "Edit" });
  waits.end("t1", "ev1");
  const afterStaleEnd = waits.pendingOf("t1");
  waits.end("t1", "ev2");

  expect(afterStaleEnd).toEqual({ eventId: "ev2", toolName: "Edit" });
  expect(waits.pendingOf("t1")).toBeNull();
  expect(waits.pendingOf("t2")).toBeNull();
});
