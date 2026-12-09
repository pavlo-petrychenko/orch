import { describe, expect, test } from "bun:test";

import type { JsonValue } from "@/core/types/json.typedefs.ts";
import { TERMINAL_RESOLVE_REASON } from "@/modules/events/index.ts";
import {
  PERMISSION_DENIED_MESSAGE,
  PERMISSION_TIMEOUT_REASON,
} from "@/modules/gates/constants/gates.constants.ts";
import { PermissionGateService } from "@/modules/gates/services/permissionGate.service.ts";
import { makeEventsHarness, PERSON_TERMINAL } from "@/testing/fixtures/events.fixture.ts";
import { AGENT_TERMINAL } from "@/testing/fixtures/signals.fixture.ts";

const SESSION = { session_id: "s1" };
const SUGGESTION = {
  type: "addRules",
  rules: [{ toolName: "Bash", ruleContent: "echo:*" }],
};
const PROMPT = {
  ...SESSION,
  tool_name: "Bash",
  tool_input: { command: "echo hi" },
  permission_suggestions: [SUGGESTION],
};
const TOOL_DONE = { ...SESSION, tool_name: "Bash", tool_input: { command: "echo hi" } };

const allowed = (updated?: readonly JsonValue[]) => ({
  hookSpecificOutput: {
    hookEventName: "PermissionRequest",
    decision:
      updated === undefined
        ? { behavior: "allow" }
        : { behavior: "allow", updatedPermissions: updated },
  },
});

const denied = (message: string) => ({
  hookSpecificOutput: {
    hookEventName: "PermissionRequest",
    decision: { behavior: "deny", message },
  },
});

function rig() {
  const harness = makeEventsHarness();
  const open = () => {
    const event = harness.events.live(null).find((e) => e.kind === "permission");
    if (event === undefined) throw new Error("no permission event is open");
    return event;
  };
  return { ...harness, open };
}

describe("The user answers in time", () => {
  test("allow: the hook returns the decision, the event is closed and the agent works on", async () => {
    const { startHook, call, open, agentState, events } = rig();
    const { answer } = await startHook("PermissionRequest", PROMPT);
    const event = open();

    const during = [event.priority, event.state, event.title, agentState()];
    const result = await call(
      "queue.allow",
      { id: event.id, decision: "allow" },
      PERSON_TERMINAL,
    );

    expect(during).toEqual([1, "open", "Bash: echo hi", "waiting_permission"]);
    expect(result.ok).toBe(true);
    expect(await answer).toEqual(allowed());
    expect(events.byId(event.id)).toMatchObject({
      state: "resolved",
      answer: { action: "allow", via: "hook" },
    });
    expect(agentState()).toBe("working");
  });

  test("allow always: Claude's own suggestions come back as the rules to add", async () => {
    const { startHook, call, open } = rig();
    const { answer } = await startHook("PermissionRequest", PROMPT);

    await call(
      "queue.allow",
      { id: open().id, decision: "allow", always: true },
      PERSON_TERMINAL,
    );

    expect(await answer).toEqual(allowed([SUGGESTION]));
  });

  test("deny: the model is told why, or told a default when the user gave no reason", async () => {
    const withReason = rig();
    const first = await withReason.startHook("PermissionRequest", PROMPT);
    await withReason.call(
      "queue.deny",
      { id: withReason.open().id, decision: "deny", reason: "not on prod" },
      PERSON_TERMINAL,
    );
    const bare = rig();
    const second = await bare.startHook("PermissionRequest", PROMPT);
    await bare.call(
      "queue.deny",
      { id: bare.open().id, decision: "deny" },
      PERSON_TERMINAL,
    );

    expect(await first.answer).toEqual(denied("orch: not on prod"));
    expect(await second.answer).toEqual(denied(PERMISSION_DENIED_MESSAGE));
  });
});

describe("nobody answers", () => {
  test("after events.permission_wait_s the hook gives no decision and the event expires", async () => {
    const { startHook, clock, open, events, ctx } = rig();
    const { answer } = await startHook("PermissionRequest", PROMPT);
    const id = open().id;

    clock.advanceMs(ctx.config.events.permissionWaitS * 1000);

    expect(await answer).toBeNull();
    expect(events.byId(id)).toMatchObject({
      state: "expired",
      resolution: { by: "hook", reason: PERMISSION_TIMEOUT_REASON },
    });
  });

  test("one second before the end it is still waiting", async () => {
    const { startHook, clock, open, events, ctx } = rig();
    const { answer } = await startHook("PermissionRequest", PROMPT);
    const id = open().id;

    clock.advanceMs(ctx.config.events.permissionWaitS * 1000 - 1000);
    await Bun.sleep(0);

    expect(events.byId(id)?.state).toBe("open");
    clock.advanceMs(1000);
    expect(await answer).toBeNull();
  });
});

describe("the terminal answers first", () => {
  test("the tool's own result closes the event as answered in the terminal", async () => {
    const { startHook, hook, open, events, agentState } = rig();
    const { answer } = await startHook("PermissionRequest", PROMPT);
    const id = open().id;

    await hook("PostToolUse", TOOL_DONE);

    expect(await answer).toBeNull();
    expect(events.byId(id)).toMatchObject({
      state: "resolved",
      resolution: { reason: TERMINAL_RESOLVE_REASON },
    });
    expect(agentState()).toBe("working");
  });

  test("the result of another tool does not close it", async () => {
    const { startHook, hook, open, events, clock, ctx } = rig();
    const { answer } = await startHook("PermissionRequest", PROMPT);
    const id = open().id;

    await hook("PostToolUse", { ...SESSION, tool_name: "Read", tool_input: {} });
    await Bun.sleep(0);
    const still = events.byId(id)?.state;
    clock.advanceMs(ctx.config.events.permissionWaitS * 1000);
    await answer;

    expect(still).toBe("open");
  });

  test("a prompt typed in the terminal, or a Stop, means the prompt is over too", async () => {
    const typed = rig();
    const first = await typed.startHook("PermissionRequest", PROMPT);
    const typedId = typed.open().id;
    await typed.hook("UserPromptSubmit", { ...SESSION, prompt: "no, stop" });
    const stopped = rig();
    const second = await stopped.startHook("PermissionRequest", PROMPT);
    const stoppedId = stopped.open().id;
    await stopped.hook("Stop", SESSION);

    expect(await first.answer).toBeNull();
    expect(await second.answer).toBeNull();
    expect(typed.events.byId(typedId)?.resolution?.reason).toBe(TERMINAL_RESOLVE_REASON);
    expect(stopped.events.byId(stoppedId)?.resolution?.reason).toBe(
      TERMINAL_RESOLVE_REASON,
    );
  });
});

describe("a prompt that is not live", () => {
  test("a replayed PermissionRequest is recorded but raises no event and waits for nothing", async () => {
    const { hook, events } = rig();

    const answer = await hook("PermissionRequest", PROMPT, AGENT_TERMINAL, true);

    expect(answer).toBeNull();
    expect(events.live(null)).toEqual([]);
  });

  test("after a restart the permission events nobody waits on are expired", async () => {
    const { startHook, ctx, open, events } = rig();
    await startHook("PermissionRequest", PROMPT);
    const id = open().id;
    const restarted = new PermissionGateService(ctx);

    restarted.expireOrphans();

    expect(events.byId(id)?.state).toBe("expired");
  });
});
