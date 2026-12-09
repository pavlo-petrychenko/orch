import { expect, test } from "bun:test";

import { BoardSchema } from "./board.schema.ts";

const EMPTY = {
  v: 1,
  rev: 0,
  at: 0,
  writtenAt: 0,
  person: { id: "person", name: null },
  orchestrators: [],
  workspaces: [],
  queue: [],
  agents: [],
  activity: [],
  locks: [],
};

test("an empty board is valid", () => {
  expect(BoardSchema.safeParse(EMPTY).success).toBe(true);
});

test("a board of another shape version is refused, so a UI never reads what it does not know", () => {
  expect(BoardSchema.safeParse({ ...EMPTY, v: 2 }).success).toBe(false);
});

test("an agent state the board does not know is refused", () => {
  const board = {
    ...EMPTY,
    agents: [
      {
        id: "ag-1",
        name: "lane",
        orchestratorId: "or-1",
        orchestrator: "billing",
        terminalId: "t1",
        state: "sleeping",
        since: 0,
        line: "",
      },
    ],
  };

  expect(BoardSchema.safeParse(board).success).toBe(false);
});

test("the person is named by the neutral id; a board with no person is refused", () => {
  expect(
    BoardSchema.safeParse({ ...EMPTY, person: { id: "person", name: "Ann" } }).success,
  ).toBe(true);
  expect(
    BoardSchema.safeParse({ ...EMPTY, person: { id: "ann", name: "Ann" } }).success,
  ).toBe(false);
  const { person: _person, ...noPerson } = EMPTY;
  expect(BoardSchema.safeParse(noPerson).success).toBe(false);
});
