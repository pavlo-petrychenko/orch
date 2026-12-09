import { expect, test } from "bun:test";

import type { Agent } from "@/modules/journal/entities/agent.entity.ts";

import { agentWakeText, overdueLine, shortTime, withNote } from "./agentText.utils.ts";

const BASE = { name: "lane", line: "turn ended (done)", expectation: null } as const;

function text(agent: Partial<Agent>): string {
  // SAFETY: agentWakeText reads only name, state, line and expectation.
  return agentWakeText({ ...BASE, state: "turn_ended", ...agent } as Agent);
}

test("each state words its wake for the orchestrator", () => {
  expect(shortTime(0)).toBe("1970-01-01T00:00Z");
  expect(withNote("done", "  ")).toBe("done");
  expect(withNote("done", " shipped ")).toBe("done: shipped");
  expect(text({})).toBe("agent lane: turn ended (done)");
});

const overdue = (agent: Partial<Agent>): string =>
  // SAFETY: overdueLine reads only state, line and expectation.
  overdueLine({ ...BASE, state: "turn_ended", ...agent } as Agent);

test("an agent-owned state past its deadline says what did not happen", () => {
  expect(overdue({ state: "background", line: "background until x" })).toBe(
    "background time is up (background until x)",
  );
  expect(
    overdue({ state: "waiting_external", expectation: { what: "CI", by: 60_000 } }),
  ).toBe('"CI" expected by 1970-01-01T00:01Z did not arrive');
});
