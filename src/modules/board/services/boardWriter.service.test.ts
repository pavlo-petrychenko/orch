import { describe, expect, test } from "bun:test";

import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import { BoardSchema } from "@/modules/board/schemas/board.schema.ts";
import { makeFsFake } from "@/testing/fakes/fs.fake.ts";
import {
  makeEventsHarness,
  PERSON_TERMINAL,
  recordOf,
} from "@/testing/fixtures/events.fixture.ts";
import { configFrom } from "@/testing/fixtures/journal.fixture.ts";
import { makePlansHarness } from "@/testing/fixtures/plans.fixture.ts";
import { AGENT_TERMINAL, ORCH_TERMINAL } from "@/testing/fixtures/signals.fixture.ts";
import { TEST_PATHS } from "@/testing/fixtures/testGateways.fixture.ts";

import { BoardWriterService } from "./boardWriter.service.ts";

const BOARD = `${TEST_PATHS.ui}/board.json`;
const eventFile = (id: string) => `${TEST_PATHS.ui}/events/${id}.json`;
const DAY = 86_400_000;

/** An fs that remembers every file it was asked to write or rename onto. */
function spyFs() {
  const base = makeFsFake();
  const written: string[] = [];
  const renamed: string[] = [];
  const fs = {
    ...base,
    writeFile: (path: AbsPath, text: string) => {
      written.push(path);
      return base.writeFile(path, text);
    },
    rename: (from: AbsPath, to: AbsPath) => {
      renamed.push(to);
      return base.rename(from, to);
    },
  };
  return { base, fs, written, renamed };
}

function rig() {
  const spy = spyFs();
  const harness = makeEventsHarness(undefined, { fs: spy.fs });
  return { ...harness, ...spy, writer: new BoardWriterService(harness.ctx) };
}

async function scene(harness: ReturnType<typeof rig>) {
  const low = await harness.raise({ priority: 3, title: "Low one" });
  const asked = await harness.raise({ title: "Which database?", dedupeKey: "b" });
  const fyi = await harness.call(
    "events.create",
    {
      kind: "fyi",
      title: "Build is green",
      blocks: [{ type: "text", text: "all 3 jobs passed" }],
    },
    AGENT_TERMINAL,
  );
  return { low, asked, fyi: String(recordOf(fyi)["id"]) };
}

describe("board.json", () => {
  test("holds who runs, what waits on the user by priority, the agents and the Activity list", async () => {
    const harness = rig();
    const { low, asked, fyi } = await scene(harness);

    await harness.writer.tick();
    const board = BoardSchema.parse(JSON.parse(harness.base.files.get(BOARD) ?? "null"));

    expect(board).toEqual({
      v: 1,
      rev: 8,
      at: 1_700_000_000_000,
      writtenAt: 1_700_000_000_000,
      person: { id: "person", name: null },
      locks: [],
      orchestrators: [
        {
          id: "or-1",
          name: "billing",
          terminalId: "t-orch",
          status: "unknown",
          error: null,
          summary: "2 waiting on you, first: P2 Which database?; 0 of 1 agents working",
          workspace: null,
          spaceId: null,
          model: null,
          tagged: null,
          lastAt: 1_700_000_000_000,
          counts: { waiting: 2, p1: 0, p2: 1, p3: 1, agents: 1, agentsWorking: 0 },
        },
      ],
      workspaces: [{ id: "other", label: "other", path: null }],
      queue: [
        {
          id: asked,
          kind: "question",
          priority: 2,
          state: "open",
          title: "Which database?",
          from: "billing / lane",
          createdAt: 1_700_000_000_000,
          asks: 0,
          orchestratorId: "or-1",
          orchestratorClosed: false,
          agentId: "ag-1",
          agent: "lane",
          line: "Two stores fit; the migration cannot start before this is decided.",
          pings: 0,
          snoozedUntil: null,
          staleRemoveAt: null,
          images: 0,
          heldBy: null,
          plan: null,
        },
        {
          id: low,
          kind: "question",
          priority: 3,
          state: "open",
          title: "Low one",
          from: "billing / lane",
          createdAt: 1_700_000_000_000,
          asks: 0,
          orchestratorId: "or-1",
          orchestratorClosed: false,
          agentId: "ag-1",
          agent: "lane",
          line: "Two stores fit; the migration cannot start before this is decided.",
          pings: 0,
          snoozedUntil: null,
          staleRemoveAt: null,
          images: 0,
          heldBy: null,
          plan: null,
        },
      ],
      agents: [
        {
          id: "ag-1",
          name: "lane",
          orchestratorId: "or-1",
          orchestrator: "billing",
          terminalId: "t-agent",
          spaceId: null,
          state: "waiting_person",
          since: 1_700_000_000_000,
          deadlineAt: 1_700_000_000_000,
          line: "waits on the user: Low one",
          waiting: 2,
          personActive: false,
          personActiveUntil: null,
          locks: [],
        },
      ],
      activity: [
        {
          id: fyi,
          kind: "fyi",
          title: "Build is green",
          from: "billing / lane",
          orchestratorId: "or-1",
          state: "resolved",
          at: 1_700_000_000_000,
        },
      ],
    });
  });

  test("an orchestrator is working while the user's prompt runs and idle after its Stop", async () => {
    const { hook, writer, base } = rig();
    const statusAfter = async (event: "UserPromptSubmit" | "Stop") => {
      await hook(event, { prompt: "hi" }, ORCH_TERMINAL);
      await writer.tick();
      return BoardSchema.parse(JSON.parse(base.files.get(BOARD) ?? "null"))
        .orchestrators[0]?.status;
    };

    const working = await statusAfter("UserPromptSubmit");
    const idle = await statusAfter("Stop");

    expect([working, idle]).toEqual(["working", "idle"]);
  });

  test("an orchestrator with nothing waiting says how many agents work", async () => {
    const { writer, base } = rig();

    await writer.tick();
    const board = BoardSchema.parse(JSON.parse(base.files.get(BOARD) ?? "null"));

    expect(board.orchestrators[0]?.summary).toBe("1 of 1 agents working");
    expect(board.queue).toEqual([]);
  });
});

describe("events/<id>.json", () => {
  test("every event on the board has its full view, blocks included", async () => {
    const harness = rig();
    const { asked, fyi } = await scene(harness);

    await harness.writer.tick();

    const view = JSON.parse(harness.base.files.get(eventFile(asked)) ?? "null");
    expect(view).toMatchObject({
      id: asked,
      kind: "question",
      orchestrator: "billing",
      agent: "lane",
      blocks: [{ type: "text" }, { type: "options" }],
    });
    expect(harness.base.files.has(eventFile(fyi))).toBe(true);
  });
});

describe("when it writes", () => {
  test("nothing is written while the log has not moved", async () => {
    const harness = rig();
    await scene(harness);
    await harness.writer.tick();
    const before = harness.written.length;

    await harness.writer.tick();

    expect(harness.written).toHaveLength(before);
  });

  test("a change rewrites the board and only the event that changed", async () => {
    const harness = rig();
    const { asked, low } = await scene(harness);
    await harness.writer.tick();
    harness.written.length = 0;

    await harness.call("queue.answer", { id: asked, text: "A" }, PERSON_TERMINAL);
    await harness.writer.tick();

    expect(harness.written.toSorted()).toEqual(
      [
        `${TEST_PATHS.ui}/.board.json.tmp`,
        `${TEST_PATHS.ui}/events/.${asked}.json.tmp`,
      ].toSorted(),
    );
    expect(harness.base.files.has(eventFile(low))).toBe(true);
  });

  test("an Ask and its reply rewrite the event file, though they move no version", async () => {
    const harness = rig();
    const { asked } = await scene(harness);
    await harness.writer.tick();

    await harness.call(
      "queue.ask",
      { id: asked, text: "what is this about?" },
      PERSON_TERMINAL,
    );
    await harness.call(
      "events.ask_reply",
      { id: asked, text: "the database choice" },
      AGENT_TERMINAL,
    );
    await harness.writer.tick();

    const view = JSON.parse(harness.base.files.get(eventFile(asked)) ?? "{}");
    expect(view.asks.map((ask: { text: string }) => ask.text)).toEqual([
      "what is this about?",
      "the database choice",
    ]);
  });

  test("board.json is written again after 30 s even when nothing changed, with a new writtenAt", async () => {
    const harness = rig();
    await harness.writer.tick();
    harness.written.length = 0;
    const first = JSON.parse(harness.base.files.get(BOARD) ?? "{}").writtenAt;

    harness.clock.advanceMs(29_000);
    await harness.writer.tick();
    expect(harness.written).toEqual([]);
    harness.clock.advanceMs(1_000);
    await harness.writer.tick();

    expect(harness.written).toEqual([`${TEST_PATHS.ui}/.board.json.tmp`]);
    expect(JSON.parse(harness.base.files.get(BOARD) ?? "{}").writtenAt).toBe(
      first + 30_000,
    );
    expect(harness.writer.nextDueAt()).toBe(first + 60_000);
  });

  test("a log change that no reader sees leaves board.json alone", async () => {
    const harness = rig();
    await harness.writer.tick();
    harness.written.length = 0;

    await harness.hook("PreToolUse", { tool_name: "Read", tool_input: {} });
    await harness.writer.tick();

    expect(harness.written).toEqual([]);
  });

  test("every file is written to a temporary name and renamed over its target", async () => {
    const harness = rig();
    const { asked } = await scene(harness);

    await harness.writer.tick();

    expect(harness.written.every((path) => path.endsWith(".tmp"))).toBe(true);
    expect(harness.renamed).toContain(BOARD);
    expect(harness.renamed).toContain(eventFile(asked));
    expect([...harness.base.files.keys()].some((path) => path.endsWith(".tmp"))).toBe(
      false,
    );
  });
});

describe("what leaves the board", () => {
  test("an event that ended more than a day ago loses its file and its Activity line", async () => {
    const harness = rig();
    const { asked } = await scene(harness);
    await harness.call("events.resolve", { id: asked, reason: "done" }, AGENT_TERMINAL);
    await harness.writer.tick();
    const shown = harness.base.files.has(eventFile(asked));

    harness.clock.advanceMs(DAY + 1000);
    await harness.call("events.list", {}, PERSON_TERMINAL);
    await harness.writer.tick();

    expect(shown).toBe(true);
    expect(harness.base.files.has(eventFile(asked))).toBe(false);
  });
});

describe("a plan_review event", () => {
  test("is on the board with its plan, and its file holds the link; a plan the orchestrator holds is snoozed and does not count as waiting", async () => {
    const base = makeFsFake();
    const harness = await makePlansHarness(
      configFrom({ orchestrators: { billing: { review_plans: true } } }),
      { fs: base },
    );
    harness.write("plan.submitted");
    await harness.poll();
    const writer = new BoardWriterService(harness.ctx);
    const [held] = harness.events.live(null);

    await writer.tick();
    const board = BoardSchema.parse(JSON.parse(base.files.get(BOARD) ?? "null"));
    const file = JSON.parse(base.files.get(eventFile(held?.id ?? "")) ?? "null");

    expect(board.queue).toEqual([
      {
        id: held?.id ?? "",
        kind: "plan_review",
        priority: 2,
        state: "snoozed",
        title: "Ship it",
        from: "billing / lane",
        createdAt: 1_700_000_000_000,
        asks: 0,
        orchestratorId: "or-1",
        orchestratorClosed: false,
        agentId: "ag-1",
        agent: "lane",
        line: "plan v1 from billing / lane waits for review",
        pings: 0,
        snoozedUntil: harness.clock.nowMs() + 20 * 60_000,
        staleRemoveAt: null,
        images: 0,
        heldBy: null,
        plan: {
          reviewId: "r1",
          planId: "p-aaaaaa",
          projectKey: "repo.p-aaaaaa",
          version: 1,
          url: "http://localhost:4620/?project=repo.p-aaaaaa&version=1&review=r1",
          status: "pending",
        },
      },
    ]);
    expect(board.orchestrators[0]?.counts.waiting).toBe(0);
    expect(file.plan.reviewId).toBe("r1");
    expect(file.blocks).toContainEqual({
      type: "links",
      items: [
        {
          kind: "plan_review",
          label: "Open in plan review",
          url: "http://localhost:4620/?project=repo.p-aaaaaa&version=1&review=r1",
        },
      ],
    });
  });

  test("once forwarded it waits on the user; once decided it moves to Activity", async () => {
    const base = makeFsFake();
    const harness = await makePlansHarness(configFrom({}), { fs: base });
    harness.write("plan.submitted");
    await harness.poll();
    const writer = new BoardWriterService(harness.ctx);

    await writer.tick();
    const waiting = BoardSchema.parse(JSON.parse(base.files.get(BOARD) ?? "null"));
    harness.write("plan.approved");
    await harness.poll();
    await writer.tick();
    const decided = BoardSchema.parse(JSON.parse(base.files.get(BOARD) ?? "null"));

    expect(waiting.orchestrators[0]?.counts.waiting).toBe(1);
    expect(decided.queue).toEqual([]);
    expect(
      decided.activity.map((entry) => `${entry.kind} ${entry.state} ${entry.title}`),
    ).toEqual(["plan_review resolved Ship it"]);
  });
});
