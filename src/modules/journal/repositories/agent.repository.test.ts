import { expect, test } from "bun:test";

import type { Agent } from "@/modules/journal/entities/agent.entity.ts";
import { makeJournalHarness } from "@/testing/fixtures/journal.fixture.ts";

import { AgentRepository } from "./agent.repository.ts";

const AGENT: Agent = {
  id: "a1",
  orchestratorId: "o1",
  name: "lane",
  terminalId: "t2",
  sessionId: "s1",
  transcriptPath: "/p/s1.jsonl",
  state: "waiting_external",
  stateSince: 5,
  deadlineAt: 90,
  line: "expects CI",
  declaration: { kind: "background", until: 70, note: "n" },
  stopBlocked: true,
  expectation: { what: "CI", by: 90 },
  runningSubagents: 2,
  alertedTool: "tu1",
  heldBy: "Bash",
  personActiveUntil: 40,
  personPrompt: { at: 30, text: "hello there" },
  endedWith: "done",
  version: 3,
  createdAt: 1,
  releasedAt: null,
  spawn: null,
  start: null,
  archivePath: null,
};

test("an agent round-trips through its row; reads by terminal skip released agents", () => {
  const { ctx, database } = makeJournalHarness();
  database.run(
    "INSERT INTO orchestrators (id, name, created_at, updated_at) VALUES ('o1', 'billing', 0, 0)",
    [],
  );
  const agents = new AgentRepository(ctx);

  agents.save(AGENT);
  agents.save({ ...AGENT, id: "a0", name: "old", releasedAt: 3, state: "released" });

  expect(agents.byId("a1")).toEqual(AGENT);
  expect(agents.byTerminal("t2")?.id).toBe("a1");
  expect(agents.byName("o1", "lane")?.id).toBe("a1");
  expect(agents.live().map((agent) => agent.id)).toEqual(["a1"]);
  expect(agents.all().map((agent) => agent.id)).toEqual(["a0", "a1"]);
  expect(agents.byId("nope")).toBeNull();
});

test("an unreadable JSON column or state is read as absent, never a crash", () => {
  const { ctx, database } = makeJournalHarness();
  database.run(
    "INSERT INTO orchestrators (id, name, created_at, updated_at) VALUES ('o1', 'billing', 0, 0)",
    [],
  );
  const agents = new AgentRepository(ctx);
  agents.save(AGENT);

  database.run(
    "UPDATE agents SET declaration = '{bad', expect = '[1]', state = 'odd'",
    [],
  );

  expect(agents.byId("a1")).toMatchObject({
    declaration: null,
    expectation: null,
    state: "lost",
  });
});

test("a spawned agent keeps its worktree, start and archive, and two can wait with no terminal", () => {
  const { ctx, database } = makeJournalHarness();
  database.run(
    "INSERT INTO orchestrators (id, name, created_at, updated_at) VALUES ('o1', 'billing', 0, 0)",
    [],
  );
  const agents = new AgentRepository(ctx);
  const spawned: Agent = {
    ...AGENT,
    state: "spawning",
    spawn: {
      repo: "/ws/r",
      worktree: "/ws/r-lane",
      branch: "lane",
      base: "HEAD",
      services: "api",
      briefPath: "/h/briefs/lane.md",
    },
    start: {
      spaceId: "sp1",
      launch: {
        command: ["claude"],
        flags: ["--add-dir", "/h/briefs"],
        cwd: "/ws/r-lane",
        env: {},
      },
      argv: ["claude", "--session-id", "u1"],
    },
    archivePath: "/h/archive/billing/lane-u1.jsonl",
  };

  agents.save(spawned);
  agents.save({ ...spawned, id: "a2", name: "two", terminalId: "", start: null });
  agents.save({ ...spawned, id: "a3", name: "three", terminalId: "", start: null });

  expect(agents.byId("a1")).toEqual(spawned);
  expect(agents.byId("a2")).toMatchObject({ terminalId: "", start: null });
  expect(database.query("SELECT origin FROM agents WHERE id = 'a1'", [])).toEqual([
    { origin: "spawned" },
  ]);
});

test("a name is the live agent's: a released twin is skipped, and two live agents cannot share one", () => {
  const { ctx, database } = makeJournalHarness();
  database.run(
    "INSERT INTO orchestrators (id, name, created_at, updated_at) VALUES ('o1', 'billing', 0, 0), ('o2', 'api', 0, 0)",
    [],
  );
  const agents = new AgentRepository(ctx);
  const gone = { ...AGENT, id: "a0", terminalId: "t0", state: "released" as const };

  agents.save({ ...gone, releasedAt: 3 });
  agents.save({ ...AGENT, id: "a9", name: "lane", terminalId: "t9", createdAt: 9 });

  expect(agents.byName("o1", "lane")?.id).toBe("a9");
  expect(agents.finalByName("o1", "lane")?.id).toBe("a0");
  expect(agents.finalByName("o1", "other")).toBeNull();
  expect(() => agents.save({ ...AGENT, id: "a8", terminalId: "t8" })).toThrow();
  agents.save({ ...AGENT, id: "a7", orchestratorId: "o2", terminalId: "t7" });
  expect(agents.byName("o2", "lane")?.id).toBe("a7");
  agents.save({ ...AGENT, id: "a9", name: "lane", terminalId: "t9", releasedAt: 10 });
  expect(agents.byName("o1", "lane")).toBeNull();
  agents.save({ ...AGENT, id: "a8", terminalId: "t8" });
  expect(agents.byName("o1", "lane")?.id).toBe("a8");
});
