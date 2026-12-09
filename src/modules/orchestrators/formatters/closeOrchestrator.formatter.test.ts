import { expect, test } from "bun:test";

import {
  closeOrchestratorArgs,
  formatCloseOrchestrator,
} from "./closeOrchestrator.formatter.ts";

const done = {
  orchestratorId: "or-1",
  name: "t1",
  alreadyClosed: false,
  agents: ["lane released"],
  transcript: null,
  wakesAcked: 2,
  timersCancelled: 1,
  notes: ["space space-1 not closed: gone"],
};

test("close-orchestrator takes a name and --agents release or close", () => {
  expect(closeOrchestratorArgs(["t1"])).toEqual({
    ok: true,
    value: { name: "t1", agents: "release" },
  });
  expect(closeOrchestratorArgs(["t1", "--agents", "close"])).toEqual({
    ok: true,
    value: { name: "t1", agents: "close" },
  });
  expect(closeOrchestratorArgs([]).ok).toBe(false);
  expect(closeOrchestratorArgs(["t1", "--agents", "kill"]).ok).toBe(false);
});

test("the report names what was done and every note", () => {
  expect(formatCloseOrchestrator(done)).toEqual([
    "closed orchestrator t1 (or-1)",
    "agents: lane released",
    "transcript not archived",
    "2 wake(s) acked, 1 timer(s) cancelled",
    "space space-1 not closed: gone",
  ]);
  expect(formatCloseOrchestrator({ ...done, alreadyClosed: true })).toEqual([
    "orchestrator t1 is closed already",
  ]);
});
