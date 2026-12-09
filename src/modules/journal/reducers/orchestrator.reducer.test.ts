import { expect, test } from "bun:test";

import { emptyState } from "@/modules/journal/utils/domainState.utils.ts";

import {
  reduceOrchestratorArchived,
  reduceOrchestratorClosed,
  reduceOrchestratorCreated,
  reduceOrchestratorRegistered,
  reduceOrchestratorRenamed,
  reduceOrchestratorStartFailed,
  reduceOrchestratorStarted,
  reduceOrchestratorTerminalLost,
} from "./orchestrator.reducer.ts";

const event = {
  type: "OrchestratorRegistered" as const,
  orchestratorId: "o1",
  name: "billing",
  terminalId: "t1",
};

test("registering again keeps the id and the time it was made and bumps the version on change", () => {
  const first = reduceOrchestratorRegistered(emptyState(), event, 100).state;
  const same = reduceOrchestratorRegistered(first, event, 200).state;
  const moved = reduceOrchestratorRegistered(
    first,
    { ...event, terminalId: "t2" },
    300,
  ).state;

  expect(same).toBe(first);
  expect(moved.orchestrators.get("o1")).toEqual({
    id: "o1",
    name: "billing",
    terminalId: "t2",
    managed: null,
    archivedAt: null,
    closedAt: null,
    startFailure: null,
    version: 2,
    createdAt: 100,
    updatedAt: 300,
  });
});

test("renaming changes the name and the version, and renaming to the same name or an unknown orchestrator changes nothing", () => {
  const first = reduceOrchestratorRegistered(emptyState(), event, 100).state;

  const renamed = reduceOrchestratorRenamed(first, "o1", "main", 400).state;

  expect(renamed.orchestrators.get("o1")).toEqual({
    id: "o1",
    name: "main",
    terminalId: "t1",
    version: 2,
    createdAt: 100,
    updatedAt: 400,
    managed: null,
    archivedAt: null,
    closedAt: null,
    startFailure: null,
  });
  expect(reduceOrchestratorRenamed(first, "o1", "billing", 400).state).toBe(first);
  expect(reduceOrchestratorRenamed(first, "nope", "x", 400).state).toBe(first);
});
const LAUNCH = {
  command: ["claude"],
  flags: ["--add-dir", "/h/orchestrators/billing"],
  cwd: "/ws",
  env: { CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD: "1" },
};

const created = reduceOrchestratorCreated(
  emptyState(),
  {
    type: "OrchestratorCreated",
    orchestratorId: "o1",
    name: "billing",
    home: "/h/orchestrators/billing",
    workspace: "/ws",
    scope: ["/ws/website"],
    sessionId: "u1",
    launch: LAUNCH,
  },
  100,
).state;

test("orch new creates a managed orchestrator with no terminal; a start gives it one", () => {
  const started = reduceOrchestratorStarted(
    created,
    {
      type: "OrchestratorStarted",
      orchestratorId: "o1",
      terminalId: "t3",
      spaceId: "sp1",
      argv: ["claude", "--session-id", "u1"],
    },
    200,
  ).state;

  expect(created.orchestrators.get("o1")).toMatchObject({
    terminalId: null,
    version: 1,
    managed: { sessionId: "u1", spaceId: null, argv: null },
    archivedAt: null,
  });
  expect(started.orchestrators.get("o1")).toMatchObject({
    terminalId: "t3",
    version: 2,
    managed: { spaceId: "sp1", argv: ["claude", "--session-id", "u1"], launch: LAUNCH },
  });
});

test("a managed orchestrator that loses its terminal is not paged; an archived one is never started again", () => {
  const started = reduceOrchestratorStarted(
    created,
    {
      type: "OrchestratorStarted",
      orchestratorId: "o1",
      terminalId: "t3",
      spaceId: "sp1",
      argv: ["claude"],
    },
    200,
  ).state;
  const lost = reduceOrchestratorTerminalLost(
    started,
    { type: "OrchestratorTerminalLost", orchestratorId: "o1", terminalId: "t3" },
    300,
  );
  const archived = reduceOrchestratorArchived(lost.state, "o1", 400).state;
  const startedAgain = reduceOrchestratorStarted(
    archived,
    {
      type: "OrchestratorStarted",
      orchestratorId: "o1",
      terminalId: "t4",
      spaceId: "sp2",
      argv: ["claude"],
    },
    500,
  ).state;

  expect(lost.effects).toEqual([]);
  expect(lost.state.orchestrators.get("o1")?.terminalId).toBeNull();
  expect(archived.orchestrators.get("o1")?.archivedAt).toBe(400);
  expect(startedAgain).toBe(archived);
  expect(reduceOrchestratorArchived(archived, "o1", 600).state).toBe(archived);
  expect(
    reduceOrchestratorCreated(created, { ...createdEvent(), name: "x" }, 1).state,
  ).toBe(created);
});

test("registering a managed orchestrator again keeps what orch knows about it", () => {
  const moved = reduceOrchestratorRegistered(
    created,
    { ...event, terminalId: "t9" },
    300,
  );

  expect(moved.state.orchestrators.get("o1")?.managed?.sessionId).toBe("u1");
});

function createdEvent() {
  return {
    type: "OrchestratorCreated" as const,
    orchestratorId: "o1",
    name: "billing",
    home: "/h",
    workspace: "/ws",
    scope: [],
    sessionId: "u1",
    launch: LAUNCH,
  };
}

test("archiving drops any orchestrator, also one registered by hand", () => {
  const manual = reduceOrchestratorRegistered(emptyState(), event, 100).state;

  const archived = reduceOrchestratorArchived(manual, "o1", 200).state;

  expect(archived.orchestrators.get("o1")).toMatchObject({ archivedAt: 200, version: 2 });
  expect(reduceOrchestratorArchived(archived, "o1", 300).state).toBe(archived);
  expect(reduceOrchestratorArchived(archived, "nope", 300).state).toBe(archived);
});

test("closing archives it too, once, and a closed one losing its terminal pages nobody", () => {
  const manual = reduceOrchestratorRegistered(emptyState(), event, 100).state;
  const archived = reduceOrchestratorArchived(manual, "o1", 200).state;

  const closed = reduceOrchestratorClosed(archived, "o1", 300).state;
  const fresh = reduceOrchestratorClosed(manual, "o1", 400).state;
  const lost = reduceOrchestratorTerminalLost(
    closed,
    { type: "OrchestratorTerminalLost", orchestratorId: "o1", terminalId: "t1" },
    500,
  );

  expect(closed.orchestrators.get("o1")).toMatchObject({
    archivedAt: 200,
    closedAt: 300,
  });
  expect(fresh.orchestrators.get("o1")).toMatchObject({ archivedAt: 400, closedAt: 400 });
  expect(reduceOrchestratorClosed(closed, "o1", 600).state).toBe(closed);
  expect(lost.effects).toEqual([]);
  expect(lost.state.orchestrators.get("o1")?.terminalId).toBeNull();
});

test("a failed start is kept with its error and count, and a start that works clears it", () => {
  const failed = reduceOrchestratorStartFailed(
    created,
    {
      type: "OrchestratorStartFailed",
      orchestratorId: "o1",
      error: "exit 127",
      failures: 2,
    },
    150,
  ).state;
  const started = reduceOrchestratorStarted(
    failed,
    {
      type: "OrchestratorStarted",
      orchestratorId: "o1",
      terminalId: "t3",
      spaceId: "sp1",
      argv: ["claude"],
    },
    200,
  ).state;

  expect(failed.orchestrators.get("o1")?.startFailure).toEqual({
    error: "exit 127",
    failures: 2,
    at: 150,
  });
  expect(started.orchestrators.get("o1")?.startFailure).toBeNull();
});

test("an archived orchestrator takes no start failure", () => {
  const archived = reduceOrchestratorArchived(created, "o1", 120).state;

  const failed = reduceOrchestratorStartFailed(
    archived,
    { type: "OrchestratorStartFailed", orchestratorId: "o1", error: "x", failures: 1 },
    150,
  ).state;

  expect(failed).toBe(archived);
});
