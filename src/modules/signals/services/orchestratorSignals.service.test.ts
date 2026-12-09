import { describe, expect, test } from "bun:test";

import type { JsonRecord } from "@/core/types/json.typedefs.ts";
import { ORCHESTRATOR_DENY_REASON } from "@/modules/gates/constants/gates.constants.ts";
import { PersonActivityService } from "@/modules/gates/index.ts";
import { ProjectionsRepository } from "@/modules/journal/index.ts";
import { WakesService } from "@/modules/wakes/index.ts";
import {
  AGENT_TERMINAL,
  makeSignalsHarness,
  ORCH_ID,
  ORCH_TERMINAL,
} from "@/testing/fixtures/signals.fixture.ts";
import { inSequence } from "@/testing/utils/sequence.utils.ts";

const DENY = {
  hookSpecificOutput: {
    hookEventName: "PreToolUse",
    permissionDecision: "deny",
    permissionDecisionReason: ORCHESTRATOR_DENY_REASON,
  },
};

const DENIED: readonly [string, JsonRecord][] = [
  ["Bash", { command: "sleep 300 && gh pr checks 1", run_in_background: true }],
  ["Bash", { command: "hc wait t2 --status done", run_in_background: true }],
  [
    "Bash",
    { command: "until gh pr checks 1; do sleep 30; done", run_in_background: true },
  ],
  ["CronCreate", { cron: "*/5 * * * *", prompt: "check CI" }],
];

const ALLOWED: readonly [string, JsonRecord][] = [
  ["mcp__agent-plan-review__plan_review_check", { plan_id: "p1", wait_seconds: 0 }],
  ["mcp__agent-plan-review__plan_review_check", { plan_id: "p1", wait_seconds: 172800 }],
  ["Bash", { command: "sleep 2 && ls" }],
  ["Bash", { command: "bun run check", run_in_background: true }],
];

describe("the orchestrator tool gate", () => {
  test("every way to wait inside its own turn is denied with the same reason", async () => {
    const harness = makeSignalsHarness();
    const answers = await inSequence(DENIED, ([tool_name, tool_input]) =>
      harness.hook("PreToolUse", { tool_name, tool_input }, ORCH_TERMINAL),
    );
    expect(answers).toEqual(DENIED.map(() => DENY));
  });

  test("a plan review check, even a long one, a foreground sleep and a background build are allowed", async () => {
    const harness = makeSignalsHarness();
    const answers = await inSequence(ALLOWED, ([tool_name, tool_input]) =>
      harness.hook("PreToolUse", { tool_name, tool_input }, ORCH_TERMINAL),
    );
    expect(answers).toEqual(ALLOWED.map(() => null));
  });
});

describe("the orchestrator Stop gate", () => {
  test("blocks with the unacked wakes 3 times in a row, then lets it stop", async () => {
    const harness = makeSignalsHarness();
    new WakesService(harness.ctx).raise(ORCH_ID, "test:1", 1, "agent lane: turn ended");
    const answers = await inSequence([false, true, true, true], (active) =>
      harness.hook("Stop", { stop_hook_active: active }, ORCH_TERMINAL),
    );
    const rest = new ProjectionsRepository(harness.ctx).terminalRest(ORCH_TERMINAL);

    expect(answers.map((answer) => (answer === null ? "allow" : "block"))).toEqual([
      "block",
      "block",
      "block",
      "allow",
    ]);
    expect(JSON.stringify(answers[0])).toContain("agent lane: turn ended");
    expect(rest?.state).toBe("at_rest");
  });

  test("no open wake, no block; a prompt marks it busy; a replayed Stop is not gated", async () => {
    const harness = makeSignalsHarness();
    const projections = new ProjectionsRepository(harness.ctx);

    await harness.hook("UserPromptSubmit", { prompt: "hi" }, ORCH_TERMINAL);
    const busy = projections.terminalRest(ORCH_TERMINAL)?.state;
    const free = await harness.hook("Stop", { stop_hook_active: false }, ORCH_TERMINAL);
    new WakesService(harness.ctx).raise(ORCH_ID, "test:1", 1, "x");
    const replayed = await harness.hook("Stop", {}, ORCH_TERMINAL, true);
    const other = await harness.hook("Notification", {}, ORCH_TERMINAL);

    expect([busy, free, replayed, other]).toEqual(["busy", null, null, null]);
  });
});

describe("The user at the orchestrator's terminal", () => {
  test("their prompt counts; an hc message from an agent orch knows does not; one from an unknown terminal does", async () => {
    const known = makeSignalsHarness();
    await known.hook(
      "UserPromptSubmit",
      { prompt: `<hc from="${AGENT_TERMINAL}">done with the plan</hc>` },
      ORCH_TERMINAL,
    );
    const fromAgent = new PersonActivityService(known.ctx).isActive(ORCH_TERMINAL);

    const unknown = makeSignalsHarness();
    await unknown.hook(
      "UserPromptSubmit",
      { prompt: `<hc from="t999">hi from my shell</hc>` },
      ORCH_TERMINAL,
    );
    const fromShell = new PersonActivityService(unknown.ctx).isActive(ORCH_TERMINAL);

    const typed = makeSignalsHarness();
    await typed.hook("UserPromptSubmit", { prompt: "what is next?" }, ORCH_TERMINAL);
    const byHand = new PersonActivityService(typed.ctx).isActive(ORCH_TERMINAL);

    expect([fromAgent, fromShell, byHand]).toEqual([false, true, true]);
  });
});
