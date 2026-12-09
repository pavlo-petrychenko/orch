import { expect, test } from "bun:test";

import type { Wake } from "@/modules/journal/index.ts";

import { formatWakeMessage } from "./wakeMessage.formatter.ts";

function wake(id: string, reason: string, body: string): Wake {
  return {
    id,
    orchestratorId: "o1",
    reason,
    entity: `agent:${id}`,
    entityVersion: 1,
    body,
    createdAt: 0,
    deliveredAt: null,
    ackedAt: null,
    sends: 0,
    version: 1,
  };
}

test("golden: the wake text is one line that spells out the ack call", () => {
  expect(
    formatWakeMessage("billing", [
      wake("wk-3", "agent_done", "lane abc-1 finished:\n  PR #12 is green"),
      wake("wk-4", "wake_me", "check CI."),
    ]),
  ).toBe(
    'orch: 2 wakes for billing - [wk-3 agent_done] lane abc-1 finished: PR #12 is green; [wk-4 wake_me] check CI. When handled, call orch_wake_ack {"ids":["wk-3","wk-4"]}',
  );
});

test("one wake is singular, and a long body is cut", () => {
  const text = formatWakeMessage("billing", [wake("wk-1", "r", "x".repeat(500))]);

  expect(text.startsWith("orch: 1 wake for billing - [wk-1 r] ")).toBe(true);
  expect(text).toContain(`${"x".repeat(299)}…. When handled`);
});
