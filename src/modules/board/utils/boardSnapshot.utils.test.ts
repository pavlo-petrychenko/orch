import { describe, expect, test } from "bun:test";

import { DEFAULT_PERSON } from "@/core/schemas/config.schema.ts";
import {
  AgentRepository,
  type Orchestrator,
  ProjectionsRepository,
} from "@/modules/journal/index.ts";
import { makeEventsHarness, PERSON_TERMINAL } from "@/testing/fixtures/events.fixture.ts";
import {
  AGENT_ID,
  AGENT_TERMINAL,
  API_ID,
  API_TERMINAL,
  makeMessagingHarness,
  ORCH_ID,
} from "@/testing/fixtures/messaging.fixture.ts";
import { ORCH_TERMINAL } from "@/testing/fixtures/signals.fixture.ts";

import { type BoardInput, buildBoard } from "./boardSnapshot.utils.ts";

async function inputOf(
  harness: ReturnType<typeof makeEventsHarness>,
): Promise<BoardInput> {
  const projections = new ProjectionsRepository(harness.ctx);
  return {
    rev: 5,
    at: 99,
    personName: DEFAULT_PERSON,
    orchestrators: projections.orchestrators(),
    workspaces: [],
    rests: new Map(),
    agents: new AgentRepository(harness.ctx).live(),
    live: harness.events.live(null),
    finished: [],
    locks: [],
    sourceOf: () => ({ orchestrator: "billing", agent: "lane" }),
  };
}

function managedCopy(
  orchestrator: Orchestrator,
  archivedAt: number | null,
  flags: readonly string[] = [],
): Orchestrator {
  return {
    ...orchestrator,
    archivedAt,
    managed: {
      home: "/h",
      workspace: "/w",
      scope: [],
      sessionId: "s",
      launch: { command: ["claude"], flags: [...flags], cwd: "/w", env: {} },
      spaceId: "sp-1",
      argv: null,
    },
  };
}

const archivedCopy = (orchestrator: Orchestrator) => managedCopy(orchestrator, 1);

const IMAGE_BLOCKS = [
  { type: "text", text: "Two stores fit." },
  { type: "image", imageId: "a1b2c3d4e5f60718.png", caption: "the schema" },
  {
    type: "options",
    items: [
      { key: "A", label: "sqlite", detail: "one file" },
      { key: "B", label: "postgres", detail: "a server" },
    ],
  },
];

describe("the orchestrator's summary and counts", () => {
  test("a snoozed event stays in the queue but is not something waiting on the user", async () => {
    const harness = makeEventsHarness();
    await harness.raise({ title: "Wait for it", dedupeKey: "a" });
    const later = await harness.raise({ title: "Later", dedupeKey: "b", priority: 1 });
    await harness.call("queue.snooze", { id: later, forMs: 3_600_000 }, PERSON_TERMINAL);

    const board = buildBoard(await inputOf(harness));

    expect(board.queue.map((entry) => [entry.title, entry.state])).toEqual([
      ["Later", "snoozed"],
      ["Wait for it", "open"],
    ]);
    expect(board.orchestrators[0]?.counts).toMatchObject({ waiting: 1, p1: 0, p2: 1 });
    expect(board.orchestrators[0]?.summary).toBe(
      "1 waiting on you, first: P2 Wait for it; 0 of 1 agents working",
    );
  });

  test("a handed-back event stays in the queue with who holds it, but is not waiting on the user", async () => {
    const harness = makeEventsHarness();
    await harness.raise({ title: "Wait for it", dedupeKey: "a" });
    const back = await harness.raise({
      title: "One number?",
      dedupeKey: "b",
      priority: 1,
    });
    await harness.call(
      "queue.ask",
      { id: back, text: "investigate what we can do", handBack: true },
      PERSON_TERMINAL,
    );

    const board = buildBoard(await inputOf(harness));

    expect(board.queue.map((entry) => [entry.title, entry.state, entry.heldBy])).toEqual([
      ["One number?", "handed_back", "lane"],
      ["Wait for it", "open", null],
    ]);
    expect(board.orchestrators[0]?.counts).toMatchObject({ waiting: 1, p1: 0, p2: 1 });
    expect(board.agents[0]?.waiting).toBe(1);
  });

  test("with no agents and nothing waiting it says so in few words", async () => {
    const harness = makeEventsHarness();
    const input = await inputOf(harness);

    const board = buildBoard({ ...input, agents: [] });

    expect(board.orchestrators[0]?.summary).toBe("no agents");
  });

  test("an orchestrator whose terminal is gone has no status to show", async () => {
    const harness = makeEventsHarness();
    const input = await inputOf(harness);
    const [orchestrator] = input.orchestrators;

    const board = buildBoard({
      ...input,
      orchestrators:
        orchestrator === undefined ? [] : [{ ...orchestrator, terminalId: null }],
    });

    expect(board.orchestrators[0]).toMatchObject({ terminalId: null, status: "unknown" });
  });
});

describe("an orchestrator that did not start", () => {
  test("is failed, with the error, until it has a terminal", async () => {
    const harness = makeEventsHarness();
    const input = await inputOf(harness);
    const [orchestrator] = input.orchestrators;
    if (orchestrator === undefined) throw new Error("missing");
    const startFailure = { error: "herdr-app: exit 127", failures: 3, at: 5 };

    const failed = buildBoard({
      ...input,
      orchestrators: [{ ...orchestrator, terminalId: null, startFailure }],
    });
    const running = buildBoard({
      ...input,
      orchestrators: [{ ...orchestrator, startFailure }],
    });

    expect(failed.orchestrators[0]).toMatchObject({
      status: "failed",
      error: "herdr-app: exit 127",
    });
    expect(running.orchestrators[0]).toMatchObject({ error: null });
    expect(running.orchestrators[0]?.status).not.toBe("failed");
  });
});

describe("an archived orchestrator", () => {
  test("is not listed, but its agents and events still name it", async () => {
    const harness = makeEventsHarness();
    await harness.raise({ title: "Old question" });
    const input = await inputOf(harness);
    const [orchestrator] = input.orchestrators;
    const archived = orchestrator === undefined ? [] : [archivedCopy(orchestrator)];

    const board = buildBoard({ ...input, orchestrators: archived });

    expect(board.orchestrators).toEqual([]);
    expect(board.queue).toHaveLength(1);
    expect(board.agents[0]?.orchestrator).toBe("billing");
    expect(board.queue[0]?.orchestratorClosed).toBe(false);
  });

  test("a closed one marks its open events, which stay", async () => {
    const harness = makeEventsHarness();
    await harness.raise({ title: "Old question" });
    const input = await inputOf(harness);
    const [orchestrator] = input.orchestrators;
    const closed =
      orchestrator === undefined ? [] : [{ ...archivedCopy(orchestrator), closedAt: 2 }];

    const board = buildBoard({ ...input, orchestrators: closed });

    expect(board.orchestrators).toEqual([]);
    expect(board.queue.map((entry) => entry.orchestratorClosed)).toEqual([true]);
  });
});

describe("the other lists", () => {
  test("an agent of an orchestrator that is not listed shows its id", async () => {
    const harness = makeEventsHarness();
    const input = await inputOf(harness);

    const board = buildBoard({ ...input, orchestrators: [] });

    expect(board.agents[0]).toMatchObject({
      orchestratorId: "or-1",
      orchestrator: "or-1",
    });
  });

  test("the board carries the revision and the time it was built for", async () => {
    const harness = makeEventsHarness();

    const board = buildBoard(await inputOf(harness));

    expect([board.v, board.rev, board.at]).toEqual([1, 5, 99]);
  });

  test("the person is named for the UI only when the config names them", async () => {
    const input = await inputOf(makeEventsHarness());

    expect(buildBoard(input).person).toEqual({ id: "person", name: null });
    expect(buildBoard({ ...input, personName: "Ann" }).person).toEqual({
      id: "person",
      name: "Ann",
    });
  });
});

describe("what the UI needs beyond the counts", () => {
  test("an event the orchestrator raised itself tags the user; an agent's does not", async () => {
    const harness = makeEventsHarness();
    await harness.raise({ title: "From the agent" });
    await harness.call(
      "events.create",
      { kind: "general", title: "@person look", blocks: [{ type: "text", text: "hi" }] },
      ORCH_TERMINAL,
    );

    const board = buildBoard(await inputOf(harness));
    const tagged = board.queue.find((entry) => entry.title === "@person look");

    expect(board.orchestrators[0]?.tagged).toEqual({
      eventId: tagged?.id ?? "",
      title: "@person look",
      at: 1_700_000_000_000,
    });
    expect(tagged?.agentId).toBeNull();
  });

  test("a queue entry names its agent and counts its images; the agent counts what waits", async () => {
    const harness = makeEventsHarness();
    await harness.raise({ title: "Schema?" });
    const input = await inputOf(harness);
    const [event] = input.live;

    const board = buildBoard({
      ...input,
      live: event === undefined ? [] : [{ ...event, blocks: IMAGE_BLOCKS }],
    });

    expect(board.queue[0]).toMatchObject({
      orchestratorId: "or-1",
      agentId: "ag-1",
      agent: "lane",
      images: 1,
      heldBy: null,
      pings: 0,
    });
    expect(board.agents[0]).toMatchObject({ waiting: 1, spaceId: null });
    expect(board.orchestrators[0]?.tagged).toBeNull();
  });

  test("a managed orchestrator shows its workspace and space", async () => {
    const harness = makeEventsHarness();
    const input = await inputOf(harness);
    const [orchestrator] = input.orchestrators;

    const board = buildBoard({
      ...input,
      orchestrators: orchestrator === undefined ? [] : [managedCopy(orchestrator, null)],
    });

    expect(board.orchestrators[0]).toMatchObject({ workspace: "/w", spaceId: "sp-1" });
  });

  test("the model is the --model of its stored launch, or null", async () => {
    const harness = makeEventsHarness();
    const input = await inputOf(harness);
    const [orchestrator] = input.orchestrators;
    if (orchestrator === undefined) throw new Error("no orchestrator");

    const named = buildBoard({
      ...input,
      orchestrators: [
        managedCopy(orchestrator, null, ["--model", "fable", "--effort", "high"]),
      ],
    });
    const unnamed = buildBoard({
      ...input,
      orchestrators: [managedCopy(orchestrator, null, ["--effort", "high"])],
    });

    expect(named.orchestrators[0]?.model).toBe("fable");
    expect(unnamed.orchestrators[0]?.model).toBeNull();
    expect(buildBoard(input).orchestrators[0]?.model).toBeNull();
  });

  test("lastAt is the newest change of the orchestrator, its terminal or its agents", async () => {
    const harness = makeEventsHarness();
    const input = await inputOf(harness);

    const board = buildBoard({
      ...input,
      rests: new Map([
        [
          "t-orch",
          { terminalId: "t-orch", state: "at_rest", changedAt: 2e12, version: 1 },
        ],
      ]),
    });

    expect(board.orchestrators[0]).toMatchObject({ status: "idle", lastAt: 2e12 });
  });
});

describe("the workspaces to choose from", () => {
  test("the configured ones in order, then other with no folder", async () => {
    const harness = makeEventsHarness();
    const input = await inputOf(harness);

    const board = buildBoard({
      ...input,
      workspaces: [{ id: "work", label: "Work stuff", path: "~/work" }],
    });

    expect(board.workspaces).toEqual([
      { id: "work", label: "Work stuff", path: "~/work" },
      { id: "other", label: "other", path: null },
    ]);
  });
});

async function boardOf(harness: ReturnType<typeof makeMessagingHarness>) {
  return buildBoard({
    rev: 1,
    at: harness.clock.nowMs(),
    personName: DEFAULT_PERSON,
    orchestrators: harness.projections.orchestrators(),
    rests: new Map(),
    agents: harness.agents.live(),
    live: [],
    finished: [],
    workspaces: [],
    locks: harness.locks.busy(null),
    sourceOf: () => ({ orchestrator: "billing", agent: "lane" }),
  });
}

describe("who is in it, and who holds what", () => {
  const PROD = { name: "prod", reason: "deploy", ttl: "30m" };

  test("an agent the user typed to is marked, with the time its mark runs out", async () => {
    const harness = makeMessagingHarness();
    await harness.hook("UserPromptSubmit", { prompt: "look at this" }, AGENT_TERMINAL);

    const board = await boardOf(harness);

    const lane = board.agents.find((agent) => agent.name === "lane");
    expect(lane).toMatchObject({ personActive: true });
    expect(lane?.personActiveUntil).toBeGreaterThan(harness.clock.nowMs());
    expect(board.agents.find((agent) => agent.name === "api")).toMatchObject({
      personActive: false,
      personActiveUntil: null,
    });
  });

  test("the mark is over once its time has passed", async () => {
    const harness = makeMessagingHarness();
    await harness.hook("UserPromptSubmit", { prompt: "look at this" }, AGENT_TERMINAL);
    const until = harness.agents.byId(AGENT_ID)?.personActiveUntil ?? 0;

    harness.clock.advanceMs(until - harness.clock.nowMs() + 1);
    const board = await boardOf(harness);

    expect(board.agents.find((agent) => agent.name === "lane")).toMatchObject({
      personActive: false,
      personActiveUntil: until,
    });
  });

  test("golden: a lock lists its holder and queue, and each agent says what it holds or waits for", async () => {
    const harness = makeMessagingHarness();
    await harness.call("messaging.lock_acquire", PROD, AGENT_TERMINAL);
    await harness.call(
      "messaging.lock_acquire",
      { ...PROD, reason: "migrate" },
      API_TERMINAL,
    );
    const now = harness.clock.nowMs();

    const board = await boardOf(harness);

    expect(board.locks).toEqual([
      {
        orchestratorId: ORCH_ID,
        name: "prod",
        holder: {
          agentId: AGENT_ID,
          agent: "lane",
          reason: "deploy",
          since: now,
          expiresAt: now + 30 * 60_000,
        },
        queue: [{ agentId: API_ID, agent: "api", reason: "migrate", since: now }],
      },
    ]);
    expect(board.agents.map((agent) => [agent.name, agent.locks])).toEqual([
      ["lane", [{ name: "prod", role: "holds" }]],
      ["api", [{ name: "prod", role: "queued" }]],
      ["writer", []],
    ]);
  });

  test("a lock nobody holds or waits for is not on the board", async () => {
    const harness = makeMessagingHarness();
    await harness.call("messaging.lock_acquire", PROD, AGENT_TERMINAL);
    await harness.call("messaging.lock_release", { name: "prod" }, AGENT_TERMINAL);

    const board = await boardOf(harness);

    expect(board.locks).toEqual([]);
  });
});
