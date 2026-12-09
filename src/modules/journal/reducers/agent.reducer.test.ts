import { describe, expect, test } from "bun:test";

import { EVENT_HELD } from "@/modules/journal/constants/journal.constants.ts";
import type { Agent, AgentState } from "@/modules/journal/entities/agent.entity.ts";
import type { AgentSignal } from "@/modules/journal/schemas/domainEvent.schema.ts";
import type {
  DomainState,
  TimerEffect,
} from "@/modules/journal/types/journal.typedefs.ts";
import { agentWakeText } from "@/modules/journal/utils/agentText.utils.ts";
import { journalTimingsFrom } from "@/modules/journal/utils/chainSchedule.utils.ts";
import {
  emptyState,
  withAgent,
  withOrchestrator,
} from "@/modules/journal/utils/domainState.utils.ts";
import { configFrom } from "@/testing/fixtures/journal.fixture.ts";

import {
  reduceAgentAdopted,
  reduceAgentClosed,
  reduceAgentDeadline,
  reduceAgentObserved,
  reduceAgentReleased,
  reduceAgentRenamed,
  reduceAgentSpawnRequested,
  reduceAgentStarted,
} from "./agent.reducer.ts";

const NOW = 1_000_000;
const MIN = 60_000;
const timings = journalTimingsFrom(configFrom({}));

function agentIn(state: AgentState, extra: Partial<Agent> = {}): Agent {
  return {
    id: "a1",
    orchestratorId: "o1",
    name: "lane",
    terminalId: "t2",
    sessionId: null,
    transcriptPath: null,
    state,
    stateSince: 0,
    deadlineAt: null,
    line: "x",
    declaration: null,
    stopBlocked: false,
    expectation: null,
    runningSubagents: 0,
    alertedTool: null,
    heldBy: null,
    personActiveUntil: null,
    personPrompt: null,
    endedWith: null,
    version: 5,
    createdAt: 0,
    releasedAt: null,
    spawn: null,
    start: null,
    archivePath: null,
    ...extra,
  };
}

function world(agent: Agent): DomainState {
  return withAgent(
    withOrchestrator(emptyState(), {
      id: "o1",
      name: "billing",
      terminalId: "t1",
      managed: null,
      archivedAt: null,
      closedAt: null,
      startFailure: null,
      version: 1,
      createdAt: 0,
      updatedAt: 0,
    }),
    agent,
  );
}

function observe(agent: Agent, signal: AgentSignal) {
  const result = reduceAgentObserved(world(agent), "a1", signal, NOW, timings);
  const next = result.state.agents.get("a1");
  const timers = result.effects.filter(
    (effect): effect is TimerEffect => effect.kind === "timer",
  );
  return { next, timers };
}

type Row = readonly [AgentState, AgentSignal, AgentState, number | null, Partial<Agent>?];

const PERM: AgentSignal = { kind: "permission", toolName: "Bash", detail: "echo" };

/** (from, signal, to, deadline of the one timer or null for none, extra fields) */
const TABLE: readonly Row[] = [
  ["working", { kind: "prompt", byPerson: false }, "working", null],
  ["turn_ended", { kind: "prompt", byPerson: false }, "working", null],
  ["background", { kind: "prompt", byPerson: true }, "working", null],
  ["waiting_external", { kind: "prompt", byPerson: false }, "working", null],
  ["lost", { kind: "prompt", byPerson: false }, "working", null],
  ["working", { kind: "tool", toolName: "Read" }, "working", null],
  ["stalled", { kind: "tool", toolName: "Read" }, "working", null],
  ["turn_ended", { kind: "tool", toolName: "Read" }, "working", null],
  ["background", { kind: "tool", toolName: "Read" }, "background", null],
  ["waiting_external", { kind: "tool", toolName: "Read" }, "waiting_external", null],
  [
    "waiting_permission",
    { kind: "tool", toolName: "Read" },
    "waiting_permission",
    null,
    { heldBy: "Bash" },
  ],
  [
    "waiting_permission",
    { kind: "tool", toolName: "Bash" },
    "working",
    null,
    { heldBy: "Bash" },
  ],
  ["waiting_person", { kind: "tool", toolName: "Edit" }, "working", null],
  [
    "waiting_person",
    { kind: "tool", toolName: "Edit" },
    "waiting_person",
    null,
    { heldBy: "AskUserQuestion" },
  ],
  ["working", PERM, "waiting_permission", NOW],
  ["waiting_permission", PERM, "waiting_permission", null],
  ["working", { kind: "ask", question: "which?" }, "waiting_person", NOW],
  [
    "working",
    { kind: "planReview", toolName: "plan_review_submit" },
    "waiting_person",
    NOW,
  ],
  ["waiting_person", { kind: "planReview", toolName: "x" }, "waiting_person", null],
  ["working", { kind: "stop", backgroundTasks: 0 }, "turn_ended", NOW],
  [
    "working",
    { kind: "stop", backgroundTasks: 0 },
    "turn_ended",
    NOW,
    { declaration: { kind: "done", until: null, note: "" } },
  ],
  [
    "working",
    { kind: "stop", backgroundTasks: 0 },
    "background",
    NOW + 30 * MIN,
    { declaration: { kind: "background", until: null, note: "" } },
  ],
  [
    "working",
    { kind: "stop", backgroundTasks: 0 },
    "background",
    NOW + 5 * MIN,
    { declaration: { kind: "background", until: NOW + 5 * MIN, note: "" } },
  ],
  ["working", { kind: "stop", backgroundTasks: 1 }, "background", NOW + 30 * MIN],
  ["waiting_person", { kind: "stop", backgroundTasks: 0 }, "waiting_person", null],
  ["waiting_external", { kind: "stop", backgroundTasks: 0 }, "waiting_external", null],
  [
    "working",
    { kind: "expect", what: "CI", by: NOW + 60 * MIN },
    "waiting_external",
    NOW + 60 * MIN,
  ],
  [
    "working",
    { kind: "stalled", toolUseId: "tu1", detail: "Bash 13 min" },
    "stalled",
    NOW,
  ],
  ["turn_ended", { kind: "stalled", toolUseId: "tu1", detail: "d" }, "turn_ended", null],
  ["working", { kind: "lost", reason: "terminal gone" }, "lost", NOW],
  ["background", { kind: "lost", reason: "terminal gone" }, "lost", NOW],
  ["lost", { kind: "lost", reason: "again" }, "lost", null],
  ["released", { kind: "prompt", byPerson: true }, "released", null],
  ["released", PERM, "released", null],
  [
    "lost",
    { kind: "session", sessionId: "s2", transcriptPath: "/t.jsonl" },
    "working",
    null,
  ],
  ["working", { kind: "stopBlocked" }, "working", null],
  ["working", { kind: "subagent", delta: 1 }, "working", null],
  [
    "working",
    { kind: "declare", declaration: "done", until: null, note: "n" },
    "working",
    null,
  ],
];

describe("the agent state machine", () => {
  test("each (state, signal) gives the right next state and its one deadline timer", () => {
    const outcomes = TABLE.map(([from, signal, , , extra]) => {
      const { next, timers } = observe(agentIn(from, extra), signal);
      for (const timer of timers) {
        expect(timer.entity).toBe("agent:a1");
        expect(timer.entityVersion).toBe(next?.version ?? -1);
        expect(timer.event).toEqual({ type: "AgentDeadlineDue", agentId: "a1" });
      }
      return [from, signal.kind, next?.state, timers.map((timer) => timer.dueAt)];
    });

    expect(outcomes).toEqual(
      TABLE.map(([from, signal, to, deadline]) => [
        from,
        signal.kind,
        to,
        deadline === null ? [] : [deadline],
      ]),
    );
  });

  test("every non-working state entered gets exactly one deadline timer; working and released none", () => {
    const entries: readonly [Agent, AgentSignal][] = [
      [agentIn("working"), { kind: "stop", backgroundTasks: 0 }],
      [
        agentIn("working", {
          declaration: { kind: "background", until: null, note: "" },
        }),
        { kind: "stop", backgroundTasks: 0 },
      ],
      [agentIn("working"), { kind: "ask", question: "q" }],
      [agentIn("working"), PERM],
      [agentIn("working"), { kind: "expect", what: "CI", by: NOW + MIN }],
      [agentIn("working"), { kind: "stalled", toolUseId: "t", detail: "d" }],
      [agentIn("working"), { kind: "lost", reason: "gone" }],
    ];
    const seen = entries.map(([agent, signal]) => {
      const { next, timers } = observe(agent, signal);
      return [next?.state, timers.length];
    });

    expect(seen).toEqual([
      ["turn_ended", 1],
      ["background", 1],
      ["waiting_person", 1],
      ["waiting_permission", 1],
      ["waiting_external", 1],
      ["stalled", 1],
      ["lost", 1],
    ]);
    expect(
      observe(agentIn("turn_ended"), { kind: "prompt", byPerson: false }).timers,
    ).toEqual([]);
    const released = reduceAgentReleased(world(agentIn("background")), "a1", NOW);
    expect(released.state.agents.get("a1")?.state).toBe("released");
    expect(released.effects).toEqual([]);
  });

  test("a prompt starts a new turn: the declaration, the Stop gate and the expectation are cleared", () => {
    const busy = agentIn("waiting_external", {
      declaration: { kind: "done", until: null, note: "" },
      stopBlocked: true,
      expectation: { what: "CI", by: NOW },
    });

    const { next } = observe(busy, { kind: "prompt", byPerson: true });

    expect(next?.declaration).toBeNull();
    expect(next?.stopBlocked).toBe(false);
    expect(next?.expectation).toBeNull();
    expect(next?.personActiveUntil).toBe(NOW + 10 * MIN);
  });

  test("a Stop consumes the declaration and words the line after it", () => {
    const declared = agentIn("working", {
      declaration: { kind: "need_orchestrator", until: null, note: "pick a base" },
      stopBlocked: true,
    });

    const { next } = observe(declared, { kind: "stop", backgroundTasks: 0 });

    expect(next?.line).toBe("turn ended (need_orchestrator): pick a base");
    expect(next?.declaration).toBeNull();
    expect(next?.stopBlocked).toBe(false);
    expect(next?.version).toBe(6);
  });

  test("a person's window holds an orchestrator-owned deadline back to its end", () => {
    const talking = agentIn("working", { personActiveUntil: NOW + 7 * MIN });

    const { next, timers } = observe(talking, { kind: "stop", backgroundTasks: 0 });

    expect(next?.state).toBe("turn_ended");
    expect(timers.map((timer) => timer.dueAt)).toEqual([NOW + 7 * MIN]);
  });

  test("a person's prompt records when it came and its first characters; another prompt keeps them", () => {
    const idle = agentIn("turn_ended");

    const typed = observe(idle, { kind: "prompt", byPerson: true, text: "fix the bug" });
    const sent = observe(typed.next ?? idle, {
      kind: "prompt",
      byPerson: false,
      text: "<hc from=",
    });

    expect(typed.next?.personPrompt).toEqual({ at: NOW, text: "fix the bug" });
    expect(sent.next?.personPrompt).toEqual({ at: NOW, text: "fix the bug" });
    expect(sent.next?.personActiveUntil).toBe(NOW + 10 * MIN);
  });

  test("a prompt that is no person never opens the window", () => {
    const { next } = observe(agentIn("turn_ended"), {
      kind: "prompt",
      byPerson: false,
      text: '<hc from="t7k">go',
    });

    expect(next?.personActiveUntil).toBeNull();
    expect(next?.personPrompt).toBeNull();
  });

  test.each(["done", "need_orchestrator"] as const)(
    "a turn ended with `%s` is due at once even while a person's window is open",
    (kind) => {
      const talking = agentIn("working", {
        personActiveUntil: NOW + 7 * MIN,
        declaration: { kind, until: null, note: "" },
      });

      const { next, timers } = observe(talking, { kind: "stop", backgroundTasks: 0 });

      expect(next?.state).toBe("turn_ended");
      expect(next?.endedWith).toBe(kind);
      expect(timers.map((timer) => timer.dueAt)).toEqual([NOW]);
    },
  );

  test("an undeclared turn end, and an overdue background, are still held by the window", () => {
    const talking = agentIn("working", { personActiveUntil: NOW + 7 * MIN });

    const { next, timers } = observe(talking, { kind: "stop", backgroundTasks: 0 });

    expect(next?.endedWith).toBeNull();
    expect(timers.map((timer) => timer.dueAt)).toEqual([NOW + 7 * MIN]);
  });

  test("the next prompt or tool clears how the turn ended", () => {
    const ended = agentIn("turn_ended", { endedWith: "done" });

    expect(observe(ended, { kind: "tool", toolName: "Bash" }).next?.endedWith).toBeNull();
    expect(
      observe(ended, { kind: "prompt", byPerson: false }).next?.endedWith,
    ).toBeNull();
  });

  test("subagent counts never go below zero, and a repeat signal changes nothing", () => {
    const idle = agentIn("working");

    expect(observe(idle, { kind: "subagent", delta: -1 }).next).toBe(idle);
    expect(observe(idle, { kind: "subagent", delta: 1 }).next?.runningSubagents).toBe(1);
    const bound = agentIn("working", { sessionId: "s", transcriptPath: "/p" });
    expect(
      observe(bound, { kind: "session", sessionId: "s", transcriptPath: null }).next,
    ).toBe(bound);
  });
});

describe("adopt and the deadline", () => {
  test("an adopted agent starts working; an unknown orchestrator or a known id changes nothing", () => {
    const base = world(agentIn("working"));
    const adopted = reduceAgentAdopted(
      base,
      {
        type: "AgentAdopted",
        agentId: "a2",
        orchestratorId: "o1",
        name: "b",
        terminalId: "t3",
        startsAs: "working",
      },
      NOW,
    );
    const orphan = reduceAgentAdopted(
      base,
      {
        type: "AgentAdopted",
        agentId: "a3",
        orchestratorId: "nope",
        name: "c",
        terminalId: "t4",
        startsAs: "working",
      },
      NOW,
    );
    const again = reduceAgentAdopted(
      base,
      {
        type: "AgentAdopted",
        agentId: "a1",
        orchestratorId: "o1",
        name: "x",
        terminalId: "t9",
        startsAs: "working",
      },
      NOW,
    );

    expect(adopted.state.agents.get("a2")?.state).toBe("working");
    expect(adopted.state.agents.get("a2")?.version).toBe(1);
    expect(orphan.state).toBe(base);
    expect(again.state).toBe(base);
    expect(reduceAgentObserved(base, "zz", PERM, NOW, timings).state).toBe(base);
    expect(reduceAgentReleased(base, "zz", NOW).state).toBe(base);
  });

  test("a session adopted at rest starts in turn_ended, due at once, with its own deadline timer and wake text", () => {
    const base = world(agentIn("working"));
    const adoptedAs = (startsAs: "turn_ended" | "waiting_permission") =>
      reduceAgentAdopted(
        base,
        {
          type: "AgentAdopted",
          agentId: "a2",
          orchestratorId: "o1",
          name: "b",
          terminalId: "t3",
          startsAs,
        },
        NOW,
      );

    const rest = adoptedAs("turn_ended");
    const permission = adoptedAs("waiting_permission");

    const resting = rest.state.agents.get("a2");
    expect(resting).toMatchObject({
      state: "turn_ended",
      version: 1,
      deadlineAt: NOW,
      heldBy: null,
    });
    expect(rest.effects).toMatchObject([
      { kind: "timer", timerKind: "agent.deadline", dueAt: NOW, entityVersion: 1 },
    ]);
    expect(resting === undefined ? "" : agentWakeText(resting)).toBe(
      "b is at rest since adoption; read its screen",
    );
    const blocked = permission.state.agents.get("a2");
    expect(blocked).toMatchObject({ state: "waiting_permission", version: 1 });
    expect(blocked === undefined ? "" : agentWakeText(blocked)).toBe(
      "b is waiting on a permission prompt since adoption; read its screen",
    );
  });

  test("an agent adopted at rest leaves it with the next prompt, like any resting agent", () => {
    const adopted = reduceAgentAdopted(
      world(agentIn("working")),
      {
        type: "AgentAdopted",
        agentId: "a2",
        orchestratorId: "o1",
        name: "b",
        terminalId: "t3",
        startsAs: "turn_ended",
      },
      NOW,
    );

    const next = reduceAgentObserved(
      adopted.state,
      "a2",
      { kind: "prompt", byPerson: false },
      NOW + 1,
      timings,
    ).state.agents.get("a2");

    expect(next).toMatchObject({ state: "working", version: 2 });
  });

  test("a rename changes the name only: the version, so every timer keyed by it, stays", () => {
    const base = world(agentIn("turn_ended"));

    const renamed = reduceAgentRenamed(base, "a1", "docs");

    expect(renamed.state.agents.get("a1")).toEqual({
      ...agentIn("turn_ended"),
      name: "docs",
    });
    expect(renamed.effects).toEqual([]);
    expect(reduceAgentRenamed(base, "a1", "lane").state).toBe(base);
    expect(reduceAgentRenamed(base, "zz", "docs").state).toBe(base);
  });

  test("a deadline of an orchestrator-owned state raises one wake keyed by (agent, version), except while a person is active", () => {
    const step = { seq: 40, now: NOW, timings };
    const stalled = agentIn("stalled", { line: "no result from Bash for 12 min" });

    const raised = reduceAgentDeadline(world(stalled), "a1", step);
    const quiet = reduceAgentDeadline(
      world({ ...stalled, personActiveUntil: NOW + 1 }),
      "a1",
      step,
    );
    const working = reduceAgentDeadline(world(agentIn("working")), "a1", step);

    expect(
      [...raised.state.wakes.values()].map((wake) => [
        wake.entity,
        wake.entityVersion,
        wake.reason,
        wake.body,
      ]),
    ).toEqual([["agent:a1", 5, "stalled", "agent lane: no result from Bash for 12 min"]]);
    expect(raised.state.agents.get("a1")?.state).toBe("stalled");
    expect(quiet.state.wakes.size).toBe(0);
    expect(quiet.effects).toMatchObject([
      { kind: "timer", dueAt: NOW + 1, entityVersion: 5 },
    ]);
    expect(working.state.wakes.size).toBe(0);
    expect(reduceAgentDeadline(world(stalled), "zz", step).effects).toEqual([]);
  });

  test("a background that runs out moves to turn_ended and wakes the orchestrator once", () => {
    const step = { seq: 40, now: NOW, timings };
    const background = agentIn("background", {
      line: "background until 1970-01-01T00:16Z",
      declaration: { kind: "background", until: NOW, note: "" },
    });

    const result = reduceAgentDeadline(world(background), "a1", step);
    const next = result.state.agents.get("a1");

    expect(next).toMatchObject({
      state: "turn_ended",
      version: 6,
      deadlineAt: NOW,
      declaration: null,
      line: "background time is up (background until 1970-01-01T00:16Z)",
    });
    expect(
      [...result.state.wakes.values()].map((wake) => [
        wake.entityVersion,
        wake.reason,
        wake.body,
      ]),
    ).toEqual([
      [
        6,
        "background",
        "agent lane: background time is up (background until 1970-01-01T00:16Z)",
      ],
    ]);
    expect(
      result.effects.filter(
        (effect) => effect.kind === "timer" && effect.timerKind === "agent.deadline",
      ),
    ).toMatchObject([{ dueAt: NOW, entityVersion: 6 }]);
  });

  test("an expectation whose time passes moves to turn_ended, clears the expectation and wakes with what did not arrive", () => {
    const step = { seq: 40, now: NOW, timings };
    const waiting = agentIn("waiting_external", {
      expectation: { what: "CTO review", by: 0 },
    });

    const result = reduceAgentDeadline(world(waiting), "a1", step);

    expect(result.state.agents.get("a1")).toMatchObject({
      state: "turn_ended",
      expectation: null,
      version: 6,
    });
    expect(
      [...result.state.wakes.values()].map((wake) => [wake.reason, wake.body]),
    ).toEqual([
      [
        "waiting_external",
        'agent lane: "CTO review" expected by 1970-01-01T00:00Z did not arrive',
      ],
    ]);
  });

  test("the backstop timer of turn_ended finds the wake already raised and adds none", () => {
    const step = { seq: 40, now: NOW, timings };
    const first = reduceAgentDeadline(
      world(agentIn("waiting_external", { expectation: { what: "CI", by: 0 } })),
      "a1",
      step,
    );

    const again = reduceAgentDeadline(first.state, "a1", { ...step, seq: 41 });

    expect(again.state.wakes.size).toBe(1);
    expect(again.state.agents.get("a1")?.version).toBe(6);
  });

  test("while a person talks to the agent, an overdue background waits for their window instead of moving", () => {
    const step = { seq: 40, now: NOW, timings };
    const background = agentIn("background", { personActiveUntil: NOW + 1000 });

    const result = reduceAgentDeadline(world(background), "a1", step);

    expect(result.state.agents.get("a1")?.state).toBe("background");
    expect(result.state.wakes.size).toBe(0);
  });
});

describe("the deadline of a declared turn end", () => {
  test("the deadline timer of a declared turn end wakes even while a person's window is open", () => {
    const step = { seq: 40, now: NOW, timings };
    const declared = agentIn("turn_ended", {
      endedWith: "done",
      deadlineAt: NOW,
      personActiveUntil: NOW + 5 * MIN,
    });
    const undeclared = { ...declared, endedWith: null };

    const woken = reduceAgentDeadline(world(declared), "a1", step);
    const held = reduceAgentDeadline(world(undeclared), "a1", step);

    expect(woken.state.wakes.size).toBe(1);
    expect(held.state.wakes.size).toBe(0);
  });
});

describe("spawned agents", () => {
  const SPAWN = {
    repo: "/ws/repo",
    worktree: "/ws/repo-lane",
    branch: "lane",
    base: "HEAD",
    services: "",
    briefPath: "/h/briefs/lane.md",
  };
  const LAUNCH = { command: ["claude"], flags: [], cwd: "/ws/repo-lane", env: {} };
  const requested = () =>
    reduceAgentSpawnRequested(
      world(agentIn("working", { id: "a0" })),
      {
        type: "AgentSpawnRequested",
        agentId: "a1",
        orchestratorId: "o1",
        name: "lane",
        spawn: SPAWN,
      },
      NOW,
      timings,
    );
  const started = (state: DomainState) =>
    reduceAgentStarted(
      state,
      {
        type: "AgentStarted",
        agentId: "a1",
        terminalId: "t5",
        spaceId: "sp5",
        sessionId: "u1",
        launch: LAUNCH,
        argv: ["claude", "--session-id", "u1"],
      },
      NOW + MIN,
      timings,
    );

  test("a spawn waits in spawning for its worktree job, with the worktree timeout as deadline", () => {
    const result = requested();

    expect(result.state.agents.get("a1")).toMatchObject({
      state: "spawning",
      terminalId: "",
      spawn: SPAWN,
      deadlineAt: NOW + 20 * MIN,
      version: 1,
    });
    expect(result.effects).toEqual([
      expect.objectContaining({ kind: "timer", dueAt: NOW + 20 * MIN, entityVersion: 1 }),
      {
        kind: "outbox",
        channel: "worktree_job",
        target: "a1",
        payload: { agentId: "a1" },
        nextAt: NOW,
      },
    ]);
  });

  test("a started session stays spawning until its SessionStart, which makes it working", () => {
    const after = started(requested().state);
    const agent = after.state.agents.get("a1");
    const bound = agent === undefined ? undefined : observe(agent, sessionSignal()).next;

    expect(agent).toMatchObject({
      state: "spawning",
      terminalId: "t5",
      sessionId: "u1",
      deadlineAt: NOW + MIN + 120_000,
      version: 2,
      start: { spaceId: "sp5", launch: LAUNCH, argv: ["claude", "--session-id", "u1"] },
    });
    expect(after.effects).toMatchObject([{ kind: "timer", dueAt: NOW + MIN + 120_000 }]);
    expect(bound?.state).toBe("working");
  });

  test("no SessionStart in time makes the agent lost and wakes its orchestrator once", () => {
    const step = { seq: 50, now: NOW + 5 * MIN, timings };
    const waiting = started(requested().state).state;
    const preparing = requested().state;

    const timedOut = reduceAgentDeadline(waiting, "a1", step);
    const noWorktree = reduceAgentDeadline(preparing, "a1", step);

    expect(timedOut.state.agents.get("a1")).toMatchObject({
      state: "lost",
      line: "lost: no SessionStart from t5 in time",
      version: 3,
    });
    expect([...timedOut.state.wakes.values()].map((wake) => wake.body)).toEqual([
      "agent lane: lost: no SessionStart from t5 in time",
    ]);
    expect(noWorktree.state.agents.get("a1")?.line).toBe(
      "lost: its worktree was not ready in time",
    );
  });

  test("a lost agent can be started again; a closed one is final and ignores signals", () => {
    const lost = { ...agentIn("lost"), spawn: SPAWN };
    const resumed = started(world(lost));
    const closed = reduceAgentClosed(
      world(lost),
      { type: "AgentClosed", agentId: "a1", archivePath: "/h/archive/a.jsonl" },
      NOW,
    );
    const closedAgent = closed.state.agents.get("a1");

    expect(resumed.state.agents.get("a1")?.state).toBe("spawning");
    expect(closedAgent).toMatchObject({
      state: "closed",
      releasedAt: NOW,
      archivePath: "/h/archive/a.jsonl",
      deadlineAt: null,
    });
    expect(closed.effects).toEqual([]);
    expect(closedAgent === undefined ? null : observe(closedAgent, PERM).next).toBe(
      closedAgent,
    );
    expect(started(closed.state).state).toBe(closed.state);
    expect(
      reduceAgentClosed(
        closed.state,
        { type: "AgentClosed", agentId: "a1", archivePath: null },
        NOW,
      ).state,
    ).toBe(closed.state);
    expect(started(world(agentIn("working"))).effects).toEqual([]);
  });

  test("a spawn for a missing orchestrator or a taken id changes nothing", () => {
    const base = requested().state;
    const again = reduceAgentSpawnRequested(
      base,
      {
        type: "AgentSpawnRequested",
        agentId: "a1",
        orchestratorId: "o1",
        name: "x",
        spawn: SPAWN,
      },
      NOW,
      timings,
    );
    const orphan = reduceAgentSpawnRequested(
      emptyState(),
      {
        type: "AgentSpawnRequested",
        agentId: "a9",
        orchestratorId: "o9",
        name: "x",
        spawn: SPAWN,
      },
      NOW,
      timings,
    );

    expect(again.state).toBe(base);
    expect(orphan.effects).toEqual([]);
  });
});

function sessionSignal(): AgentSignal {
  return { kind: "session", sessionId: "u1", transcriptPath: "/p/u1.jsonl" };
}

function heldByEvent(): Agent {
  return agentIn("waiting_person", { heldBy: EVENT_HELD });
}

describe("eventsCleared", () => {
  test("lets an agent held by an event go back to working", () => {
    expect(observe(heldByEvent(), { kind: "eventsCleared" }).next).toMatchObject({
      state: "working",
      heldBy: null,
    });
  });

  test("restsAs turn_ended lets it go to turn_ended, owned by its orchestrator and due at once", () => {
    const { next, timers } = observe(heldByEvent(), {
      kind: "eventsCleared",
      restsAs: "turn_ended",
    });

    expect(next).toMatchObject({ state: "turn_ended", heldBy: null });
    expect(timers).toHaveLength(1);
  });

  test("leaves an agent that waits for something else alone", () => {
    const asking = agentIn("waiting_person", { heldBy: "AskUserQuestion" });

    expect(observe(asking, { kind: "eventsCleared", restsAs: "turn_ended" }).next).toBe(
      asking,
    );
  });
});
