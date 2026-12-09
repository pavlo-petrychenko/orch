import { expect, test } from "bun:test";

import { archiveArgs, formatArchive } from "./archive.formatter.ts";

test("archive takes the orchestrator's name", () => {
  expect(archiveArgs(["t1"])).toEqual({ ok: true, value: { name: "t1" } });
  expect(archiveArgs([]).ok).toBe(false);
  expect(formatArchive({ orchestratorId: "or-1", name: "t1", terminal: null })).toEqual([
    "archived orchestrator t1 (or-1); the board drops it",
  ]);
});
