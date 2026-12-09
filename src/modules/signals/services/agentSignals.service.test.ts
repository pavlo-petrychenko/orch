import { describe, expect, test } from "bun:test";

import { TerminalWatchService } from "@/modules/agents/index.ts";
import { agentStopReason } from "@/modules/gates/index.ts";
import { PlanTailService } from "@/modules/planReview/index.ts";
import { SentTextsService } from "@/modules/wakes/index.ts";
import { FAKE_SELF } from "@/testing/fakes/process.fake.ts";
import { configFrom } from "@/testing/fixtures/journal.fixture.ts";
import {
  AGENT_TERMINAL,
  makeSignalsHarness,
  recordedSession,
} from "@/testing/fixtures/signals.fixture.ts";
import { inSequence } from "@/testing/utils/sequence.utils.ts";

const QUIET = configFrom({ agents: { person_active_min: 0.0001 } });
const SESSION = {
  session_id: "s1",
  transcript_path: "/home/u/.claude/projects/p/s1.jsonl",
};
const BLOCK = { decision: "block", reason: agentStopReason(FAKE_SELF) };

/** The recorded hooks of one spike step, by the prompt that started it. */
function step(promptStart: string) {
  const all = recordedSession("spikeSession");
  const first = all.findIndex((hook) =>
    String(hook.payload["prompt"] ?? "").startsWith(promptStart),
  );
  const next = all.findIndex(
    (hook, index) => index > first && hook.event === "UserPromptSubmit",
  );
  return all.slice(first, next === -1 ? undefined : next);
}

async function turn(harness: ReturnType<typeof makeSignalsHarness>, prompt = "go") {
  harness.clock.advanceMs(1000);
  await harness.hook("UserPromptSubmit", { ...SESSION, prompt });
  harness.clock.advanceMs(1000);
}

describe("turn end", () => {
  test("with no declaration: the first Stop is blocked once, the second ends the turn and wakes", async () => {
    const harness = makeSignalsHarness(QUIET);
    await turn(harness);

    const first = await harness.hook("Stop", { ...SESSION, stop_hook_active: false });
    const second = await harness.hook("Stop", { ...SESSION, stop_hook_active: true });

    expect(first).toEqual(BLOCK);
    expect(second).toBeNull();
    expect(harness.agentState()).toBe("turn_ended");
    expect(harness.wakes()).toEqual([
      "turn_ended | agent lane: turn ended with no declaration",
    ]);
  });

  test("with a declaration through orch_status_set: no block, the note is in the wake", async () => {
    const harness = makeSignalsHarness(QUIET);
    await turn(harness);

    await harness.call(
      "agents.status_set",
      { state: "need_orchestrator", note: "pick a base branch" },
      AGENT_TERMINAL,
    );
    const stop = await harness.hook("Stop", { ...SESSION, stop_hook_active: false });

    expect(stop).toBeNull();
    expect(harness.wakes()).toEqual([
      "turn_ended | agent lane: turn ended (need_orchestrator): pick a base branch",
    ]);
  });

  test("a background declaration waits for its time, and wakes only then", async () => {
    const harness = makeSignalsHarness(QUIET);
    await turn(harness);

    await harness.call(
      "agents.status_set",
      { state: "background", until: "10m", note: "CI runs" },
      AGENT_TERMINAL,
    );
    await harness.hook("Stop", SESSION);
    const before = harness.wakes();
    harness.clock.advanceMs(10 * 60_000);
    await harness.hook("SubagentStop", SESSION);

    expect(harness.agentState()).toBe("turn_ended");
    expect(before).toEqual([]);
    expect(harness.wakes()).toHaveLength(1);
    expect(harness.wakes()[0]).toContain(
      "background | agent lane: background time is up",
    );
    expect(harness.wakes()[0]).toContain("CI runs");
  });
});

describe("waits on a person", () => {
  test("a recorded permission prompt wakes the orchestrator; its tool result ends the wait", async () => {
    const harness = makeSignalsHarness(QUIET);
    const hooks = step("Use the Bash tool to run exactly: echo one");
    const states = await inSequence(
      hooks.filter((recorded) => recorded.event !== "Stop"),
      async (hook) => {
        harness.clock.advanceMs(1000);
        // The prompt's hook stays open until the user answers; the next hook is the
        // terminal answering it, so it must not be waited for here.
        if (hook.event === "PermissionRequest") {
          await harness.startHook(hook.event, hook.payload);
        } else {
          await harness.hook(hook.event, hook.payload);
        }
        return `${hook.event}:${harness.agentState()}`;
      },
    );

    expect(states).toEqual([
      "UserPromptSubmit:working",
      "PreToolUse:working",
      "PermissionRequest:waiting_permission",
      "Notification:waiting_permission",
      "PostToolUse:working",
      "SubagentStop:working",
    ]);
    expect(harness.wakes()).toHaveLength(1);
    expect(harness.wakes()[0]).toStartWith(
      "waiting_permission | agent lane: permission prompt for Bash: echo one >",
    );
  });

  test("AskUserQuestion is refused and becomes an event: the agent waits on a person and the orchestrator is told", async () => {
    const harness = makeSignalsHarness(QUIET);
    await turn(harness);
    const ask = {
      ...SESSION,
      tool_name: "AskUserQuestion",
      tool_use_id: "tu-ask",
      tool_input: {
        questions: [{ question: "Rebase on master or on the stack?", header: "Base" }],
      },
    };

    const answer = await harness.hook("PreToolUse", ask);
    const held = harness.agentState();
    await harness.hook("Stop", SESSION);
    const kept = harness.agentState();

    expect(JSON.stringify(answer)).toContain(
      'wait for it by calling orch_event_wait {\\"id\\": \\"ev-',
    );
    expect(JSON.stringify(answer)).toContain(
      "or run in Bash: /opt/orch/bin/orch event-wait ev-",
    );
    expect([held, kept]).toEqual(["waiting_person", "waiting_person"]);
    expect(harness.wakes()).toEqual([
      "waiting_person | agent lane: waits on the user: Rebase on master or on the stack?",
    ]);
  });

  test("a plan review submit and then a check, with no plan event line: the agent works for fallback_s, then waits once", async () => {
    const harness = makeSignalsHarness(QUIET);
    await turn(harness);
    const tail = new PlanTailService(harness.ctx);
    const submit = {
      ...SESSION,
      tool_name: "mcp__agent-plan-review__plan_review_submit",
      tool_input: {},
    };
    const check = {
      ...SESSION,
      tool_name: "mcp__agent-plan-review__plan_review_check",
      tool_input: { wait_seconds: 600 },
    };

    await harness.hook("PreToolUse", submit);
    await harness.hook("PostToolUse", submit);
    await harness.hook("PreToolUse", check);
    await harness.hook("PostToolUse", check);
    const before = harness.agentState();
    harness.clock.advanceMs(10_000);
    await tail.tick();
    await tail.tick();

    expect(before).toBe("working");
    expect(harness.agentState()).toBe("waiting_person");
    expect(harness.wakes()).toEqual(["waiting_person | agent lane: plan review"]);
  });
});

describe("who typed the prompt", () => {
  test("a <task-notification> prompt is not a person: it opens no person window", async () => {
    const harness = makeSignalsHarness();
    const notification = recordedSession("spikeSession").find((hook) =>
      String(hook.payload["prompt"] ?? "").startsWith("<task-notification>"),
    );

    await harness.hook("UserPromptSubmit", notification?.payload ?? {});
    await harness.hook("Stop", { ...SESSION, stop_hook_active: true });

    expect(harness.wakes()).toEqual([
      "turn_ended | agent lane: turn ended with no declaration",
    ]);
  });

  test("a text orch itself just typed is not a person; a person holds wakes back for 10 min", async () => {
    const harness = makeSignalsHarness();
    harness.ctx.shared
      .get(SentTextsService, () => new SentTextsService(harness.ctx))
      .record(AGENT_TERMINAL, "continue with step 2");

    await harness.hook("UserPromptSubmit", {
      ...SESSION,
      prompt: "continue  with step 2",
    });
    await harness.hook("Stop", { ...SESSION, stop_hook_active: true });
    const byOrch = harness.wakes();
    await harness.hook("UserPromptSubmit", { ...SESSION, prompt: "what are you doing?" });
    await harness.hook("Stop", { ...SESSION, stop_hook_active: true });
    const held = harness.wakes();
    harness.clock.advanceMs(10 * 60_000);
    await harness.hook("SubagentStop", SESSION);

    expect(byOrch).toHaveLength(1);
    expect(held).toHaveLength(1);
    expect(harness.wakes()).toHaveLength(2);
  });
});

describe("an orch message is not a person", () => {
  test.each([
    ["the orchestrator's terminal", "t-orch"],
    ["a managed agent's terminal", "t-agent"],
  ])("a prompt <hc from> %s opens no person window", async (_name, from) => {
    const harness = makeSignalsHarness();

    await harness.hook("UserPromptSubmit", {
      ...SESSION,
      prompt: `<hc from="${from}">please continue</hc>`,
    });
    await harness.hook("Stop", { ...SESSION, stop_hook_active: true });
    const status = await harness.call("orchestrators.status", {}, null);

    expect(harness.wakes()).toHaveLength(1);
    expect(JSON.stringify(status)).toContain('"personActive":false');
  });

  test("a prompt <hc from> a terminal orch does not know stays a person: the user may send from their own shell", async () => {
    const harness = makeSignalsHarness();

    await harness.hook("UserPromptSubmit", {
      ...SESSION,
      prompt: '<hc from="t-shell">what is the state?</hc>',
    });
    await harness.hook("Stop", { ...SESSION, stop_hook_active: true });

    expect(harness.wakes()).toEqual([]);
  });

  test("status says which prompt made an agent person-active, and when", async () => {
    const harness = makeSignalsHarness();
    await harness.hook("UserPromptSubmit", {
      ...SESSION,
      prompt: "please look at the failing\ntest in the parser module, thanks",
    });

    const status = await harness.call("orchestrators.status", {}, null);

    expect(status).toMatchObject({
      ok: true,
      value: {
        orchestrators: [
          {
            agents: [
              {
                personActive: true,
                personPrompt: {
                  at: harness.clock.nowMs(),
                  text: "please look at the failing test in the p",
                },
              },
            ],
          },
        ],
      },
    });
  });

  test("a declared turn end wakes at once while a person's window is open; an undeclared one waits", async () => {
    const declared = makeSignalsHarness();
    await declared.hook("UserPromptSubmit", { ...SESSION, prompt: "hello" });
    await declared.call(
      "agents.status_set",
      { state: "done", note: "all green" },
      AGENT_TERMINAL,
    );
    await declared.hook("Stop", { ...SESSION, stop_hook_active: false });
    const undeclared = makeSignalsHarness();
    await undeclared.hook("UserPromptSubmit", { ...SESSION, prompt: "hello" });
    await undeclared.hook("Stop", { ...SESSION, stop_hook_active: true });

    expect(declared.wakes()).toEqual([
      "turn_ended | agent lane: turn ended (done): all green",
    ]);
    expect(undeclared.wakes()).toEqual([]);
  });

  test("a declared turn end still wakes when its timer is what fires, with the window open", async () => {
    const harness = makeSignalsHarness();
    await harness.hook("UserPromptSubmit", { ...SESSION, prompt: "hello" });
    await harness.call(
      "agents.status_set",
      { state: "need_orchestrator", note: "pick" },
      AGENT_TERMINAL,
    );

    await harness.hook("Stop", { ...SESSION, stop_hook_active: false });

    expect(harness.wakes()).toHaveLength(1);
  });
});

describe("session and lifecycle", () => {
  test("every hook binds the session; /clear keeps the agent, a real exit loses it", async () => {
    const harness = makeSignalsHarness(QUIET);

    await harness.hook("SessionStart", { ...SESSION, source: "startup" });
    await harness.hook("SessionEnd", { ...SESSION, reason: "clear" });
    const cleared = harness.agentState();
    await harness.hook("SessionEnd", { ...SESSION, reason: "logout" });

    expect(cleared).toBe("working");
    expect(harness.agentState()).toBe("lost");
    expect(harness.wakes()).toEqual([
      "lost | agent lane: lost: its session ended (logout)",
    ]);
    await harness.hook("SessionStart", { session_id: "s2", source: "resume" });
    expect(harness.agentState()).toBe("working");
  });

  test("the SessionEnd of a terminal already gone does not revive the agent or wake twice", async () => {
    const harness = makeSignalsHarness(QUIET);
    await turn(harness);
    const terminals = new TerminalWatchService(harness.ctx);

    terminals.onEvent({
      seq: 1,
      kind: "finished",
      terminalId: AGENT_TERMINAL,
      payload: null,
    });
    await harness.hook("SessionEnd", { ...SESSION, reason: "other" });

    expect(harness.agentState()).toBe("lost");
    expect(harness.wakes()).toEqual(["lost | agent lane: lost: its terminal finished"]);
  });

  test("a replayed Stop is never blocked", async () => {
    const harness = makeSignalsHarness(QUIET);
    await turn(harness);

    expect(await harness.hook("Stop", SESSION, AGENT_TERMINAL, true)).toBeNull();
    expect(harness.agentState()).toBe("turn_ended");
  });
});
