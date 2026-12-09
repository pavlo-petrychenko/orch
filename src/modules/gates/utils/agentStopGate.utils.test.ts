import { expect, test } from "bun:test";

import type { Agent } from "@/modules/journal/index.ts";

import { agentStopBlocks } from "./agentStopGate.utils.ts";

const AGENT = {
  state: "working",
  declaration: null,
  stopBlocked: false,
} as const satisfies Partial<Agent>;

const STOP = { stopHookActive: false, backgroundTasks: 0, replayed: false };

function blocks(agent: Partial<Agent>, stop: Partial<typeof STOP> = {}): boolean {
  // SAFETY: the gate reads only state, declaration and stopBlocked.
  return agentStopBlocks({ ...AGENT, ...agent } as Agent, { ...STOP, ...stop });
}

test("a working agent with no declaration is blocked once per turn", () => {
  expect(blocks({})).toBe(true);
  expect(blocks({ stopBlocked: true })).toBe(false);
  expect(blocks({}, { stopHookActive: true })).toBe(false);
  expect(blocks({}, { replayed: true })).toBe(false);
  expect(blocks({}, { backgroundTasks: 2 })).toBe(false);
  expect(blocks({ declaration: { kind: "done", until: null, note: "" } })).toBe(false);
  expect(blocks({ state: "waiting_person" })).toBe(false);
  expect(blocks({ state: "waiting_external" })).toBe(false);
  expect(blocks({ state: "released" })).toBe(false);
  expect(blocks({ state: "waiting_permission" })).toBe(true);
});
