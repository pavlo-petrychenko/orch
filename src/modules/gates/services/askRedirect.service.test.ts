import { describe, expect, test } from "bun:test";

import type { JsonValue } from "@/core/types/json.typedefs.ts";
import { SentTextsService } from "@/modules/wakes/index.ts";
import { makeEventsHarness, PERSON_TERMINAL } from "@/testing/fixtures/events.fixture.ts";
import { configFrom } from "@/testing/fixtures/journal.fixture.ts";
import { AGENT_TERMINAL, ORCH_TERMINAL } from "@/testing/fixtures/signals.fixture.ts";

const SESSION = { session_id: "s1" };
const ASK = {
  ...SESSION,
  tool_name: "AskUserQuestion",
  tool_input: {
    questions: [
      {
        question: "Rebase on master or on the stack?",
        options: [{ label: "master" }, { label: "the stack" }],
      },
    ],
  },
};

function denial(answer: JsonValue | null): string {
  return JSON.stringify(answer);
}

/** The text as it sits inside the JSON of a hook answer. */
function escaped(text: string): string {
  return JSON.stringify(text).slice(1, -1);
}

describe("an agent's question", () => {
  test("is refused with the event id to wait on, and the user's answer reaches the agent as that event's", async () => {
    const { hook, call, events, agentState } = makeEventsHarness();

    const answer = await hook("PreToolUse", ASK);
    const [event] = events.live(null);

    expect(denial(answer)).toContain(
      escaped(
        `Asked the user through orch as event ${event?.id}; wait for it by calling orch_event_wait {"id": "${event?.id}"}, or run in Bash: /opt/orch/bin/orch event-wait ${event?.id}. Use orch_event_create for your questions from now on, not AskUserQuestion.`,
      ),
    );
    expect(event).toMatchObject({
      kind: "question",
      priority: 2,
      title: "Rebase on master or on the stack?",
      state: "open",
    });
    expect(agentState()).toBe("waiting_person");
    const answered = await call(
      "queue.answer",
      { id: event?.id ?? "", text: "A" },
      PERSON_TERMINAL,
    );
    expect(answered.ok).toBe(true);
  });

  test("the same call twice is one event, not two", async () => {
    const { hook, events } = makeEventsHarness();

    await hook("PreToolUse", ASK);
    await hook("PreToolUse", ASK);

    expect(events.live(null)).toHaveLength(1);
  });

  test("a replayed call raises nothing and is not refused: it was already on the screen", async () => {
    const { hook, events, agentState } = makeEventsHarness();

    const answer = await hook("PreToolUse", ASK, AGENT_TERMINAL, true);

    expect(answer).toBeNull();
    expect(events.live(null)).toEqual([]);
    expect(agentState()).toBe("waiting_person");
  });
});

describe("an orchestrator's question", () => {
  test("is refused, as an event with no agent, while the user is not typing to it", async () => {
    const { hook, events } = makeEventsHarness();

    const answer = await hook("PreToolUse", ASK, ORCH_TERMINAL);

    expect(denial(answer)).toContain("The user is not at this terminal right now");
    expect(events.live(null)).toMatchObject([{ kind: "question", agentId: null }]);
  });

  test("is let through while the user is, and for as long as their window lasts", async () => {
    const { hook, clock, ctx, events } = makeEventsHarness();
    await hook(
      "UserPromptSubmit",
      { ...SESSION, prompt: "what do you think?" },
      ORCH_TERMINAL,
    );

    clock.advanceMs(ctx.config.agents.personActiveMin * 60_000 - 1);
    const inside = await hook("PreToolUse", ASK, ORCH_TERMINAL);
    clock.advanceMs(1);
    const outside = await hook("PreToolUse", ASK, ORCH_TERMINAL);

    expect(inside).toBeNull();
    expect(denial(outside)).toContain("The user is not at this terminal right now");
    expect(events.live(null)).toHaveLength(1);
  });

  test("their answer to a question that was let through starts their window again", async () => {
    const { hook, clock, ctx, events } = makeEventsHarness();
    const window = ctx.config.agents.personActiveMin * 60_000;
    await hook("UserPromptSubmit", { ...SESSION, prompt: "go on" }, ORCH_TERMINAL);

    clock.advanceMs(window - 1);
    await hook(
      "PostToolUse",
      { ...ASK, tool_response: { questions: [], answers: { "Which?": "A" } } },
      ORCH_TERMINAL,
    );
    clock.advanceMs(window - 1);
    const extended = await hook("PreToolUse", ASK, ORCH_TERMINAL);
    clock.advanceMs(2);
    const over = await hook("PreToolUse", ASK, ORCH_TERMINAL);

    expect(extended).toBeNull();
    expect(denial(over)).toContain("The user is not at this terminal right now");
    expect(events.live(null)).toHaveLength(1);
  });

  test("a question the user left unanswered, another tool's result and a replayed hook do not count", async () => {
    const { hook, clock, ctx } = makeEventsHarness();
    const window = ctx.config.agents.personActiveMin * 60_000;
    await hook("UserPromptSubmit", { ...SESSION, prompt: "go on" }, ORCH_TERMINAL);
    clock.advanceMs(window - 1);

    await hook(
      "PostToolUse",
      { ...ASK, tool_response: { questions: [], answers: {} } },
      ORCH_TERMINAL,
    );
    await hook("PostToolUse", { ...ASK, tool_response: "declined" }, ORCH_TERMINAL);
    await hook(
      "PostToolUse",
      { ...SESSION, tool_name: "Bash", tool_response: { answers: { a: "b" } } },
      ORCH_TERMINAL,
    );
    await hook(
      "PostToolUse",
      { ...ASK, tool_response: { answers: { a: "b" } } },
      ORCH_TERMINAL,
      true,
    );
    await hook(
      "UserPromptSubmit",
      { ...SESSION, prompt: "old chat" },
      ORCH_TERMINAL,
      true,
    );
    clock.advanceMs(1);

    expect(denial(await hook("PreToolUse", ASK, ORCH_TERMINAL))).toContain(
      "The user is not at this terminal right now",
    );
  });

  test("a text orch typed itself, or a background task's notice, is not the user", async () => {
    const { hook, ctx } = makeEventsHarness(configFrom({}));
    ctx.shared
      .get(SentTextsService, () => new SentTextsService(ctx))
      .record(ORCH_TERMINAL, "wake: lane is done");

    await hook(
      "UserPromptSubmit",
      { ...SESSION, prompt: "wake:  lane is done" },
      ORCH_TERMINAL,
    );
    await hook(
      "UserPromptSubmit",
      { ...SESSION, prompt: "<task-notification>build finished</task-notification>" },
      ORCH_TERMINAL,
    );
    const answer = await hook("PreToolUse", ASK, ORCH_TERMINAL);

    expect(denial(answer)).toContain("The user is not at this terminal right now");
  });
});

const FOUR_QUESTIONS = {
  ...SESSION,
  tool_name: "AskUserQuestion",
  tool_input: {
    questions: [
      {
        header: "Base",
        question: "Rebase on master or on the stack?",
        options: [{ label: "master" }, { label: "the stack" }],
      },
      {
        header: "Squash",
        question: "Squash the commits?",
        options: [{ label: "squash" }, { label: "keep" }, { label: "ask me later" }],
      },
      { header: "Label", question: "Label the PR?" },
      {
        header: "Owner",
        question: "Who reviews it?",
        options: [{ label: "Ann" }, { label: "Bo" }],
      },
    ],
  },
};

describe("a call with several questions", () => {
  test("gives one event per question, each with its own options, and the refusal names them all", async () => {
    const { hook, events } = makeEventsHarness();

    const answer = await hook("PreToolUse", FOUR_QUESTIONS, ORCH_TERMINAL);
    const live = events.live(null);

    expect(live).toHaveLength(4);
    expect(live.map((event) => event.title)).toEqual([
      "Q1 (Base): Rebase on master or on the stack?",
      "Q2 (Squash): Squash the commits?",
      "Q3 (Label): Label the PR?",
      "Q4 (Owner): Who reviews it?",
    ]);
    expect(live.map((event) => event.blocks[1])).toMatchObject([
      { items: [{ label: "master" }, { label: "the stack" }] },
      { items: [{ label: "squash" }, { label: "keep" }, { label: "ask me later" }] },
      { items: [{ label: "Yes" }, { label: "No" }] },
      { items: [{ label: "Ann" }, { label: "Bo" }] },
    ]);
    expect(live.map((event) => event.dedupeKey?.split(":").at(-1))).toEqual([
      "0",
      "1",
      "2",
      "3",
    ]);
    for (const event of live) expect(denial(answer)).toContain(event.id);
  });

  test("the agent's refusal names every event and the way to wait on each", async () => {
    const { hook, events } = makeEventsHarness();

    const answer = await hook("PreToolUse", FOUR_QUESTIONS);
    const live = events.live(null);

    for (const event of live) {
      expect(denial(answer)).toContain(event.id);
      expect(denial(answer)).toContain(`/opt/orch/bin/orch event-wait ${event.id}`);
    }
  });

  test("the same call twice is still four events", async () => {
    const { hook, events } = makeEventsHarness();

    await hook("PreToolUse", FOUR_QUESTIONS, ORCH_TERMINAL);
    await hook("PreToolUse", FOUR_QUESTIONS, ORCH_TERMINAL);

    expect(events.live(null)).toHaveLength(4);
  });

  test("answering one leaves the others open, and its answer is delivered alone, naming its question", async () => {
    const { hook, call, events } = makeEventsHarness();
    await hook("PreToolUse", FOUR_QUESTIONS, ORCH_TERMINAL);
    const [, second] = events.live(null);

    await call("queue.answer", { id: second?.id ?? "", text: "B" }, PERSON_TERMINAL);
    const open = events.live(null).filter((event) => event.state === "open");
    const stop = await hook("Stop", SESSION, ORCH_TERMINAL);

    expect(open.map((event) => event.id)).not.toContain(second?.id);
    expect(open).toHaveLength(3);
    const reason = denial(stop);
    expect(reason).toContain(
      escaped(
        `the user answered event ${second?.id} ("Q2 (Squash): Squash the commits?"): chose B (keep).`,
      ),
    );
    for (const event of open) expect(reason).not.toContain(event.id);
  });
});
