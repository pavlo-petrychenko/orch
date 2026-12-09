import { expect, test } from "bun:test";

import { formatGrantsList, grantsListArgs } from "./grants.formatter.ts";

const GRANT = {
  id: "gr-4",
  agent: "lane",
  agentId: "ag-1",
  orchestrator: "billing",
  what: "deploy to stage",
  scope: "api only",
  until: Date.UTC(2026, 11, 7, 15, 30),
  at: 0,
};

test("golden: a grant is a line with its scope and its end; an open one has neither", () => {
  expect(
    formatGrantsList({
      now: 0,
      grants: [GRANT, { ...GRANT, id: "gr-5", scope: null, until: null }],
    }),
  ).toEqual([
    "gr-4 billing/lane: deploy to stage [api only], until 2026-12-07T15:30Z",
    "gr-5 billing/lane: deploy to stage",
  ]);
});

test("no grants says so", () => {
  expect(formatGrantsList({ now: 0, grants: [] })).toEqual(["no grants in force"]);
});

test("the CLI takes --agent and nothing else", () => {
  expect(grantsListArgs([])).toEqual({ ok: true, value: {} });
  expect(grantsListArgs(["--agent", "lane"])).toEqual({
    ok: true,
    value: { agent: "lane" },
  });
  expect(grantsListArgs(["lane"]).ok).toBe(false);
});
