import { expect, test } from "bun:test";

import type { QueueEvent } from "@/modules/journal/index.ts";

import {
  blocksOf,
  contextOf,
  sourceLabel,
  toSummary,
  toView,
} from "./eventView.utils.ts";

const EVENT: QueueEvent = {
  id: "ev_1",
  kind: "permission",
  priority: 2,
  title: "Run rm",
  line: "wants to delete",
  blocks: [{ type: "code", lang: "sh", text: "rm -rf cache" }],
  orchestratorId: "o1",
  agentId: "a1",
  terminalId: "t1",
  createdBy: "hook",
  dedupeKey: "k",
  permission: { toolName: "Bash", toolInput: { command: "rm" }, suggestions: [] },
  plan: null,
  state: "open",
  version: 3,
  snoozedUntil: null,
  staleAt: null,
  staleRemoveAt: null,
  answer: null,
  resolution: null,
  asks: [
    { id: "m1", from: "person", to: "agent", text: "why", at: 5, deliveredAt: null },
  ],
  pings: 1,
  lastPingAt: 4,
  touchedAt: 3,
  createdAt: 2,
  updatedAt: 6,
};

test("a view carries names for ids and drops the internal fields", () => {
  const view = toView(EVENT, { orchestrator: "main", agent: "lane" });

  expect(view).toMatchObject({
    id: "ev_1",
    orchestrator: "main",
    agent: "lane",
    permission: { toolName: "Bash", toolInput: { command: "rm" } },
    pings: 1,
  });
  expect(view).not.toHaveProperty("dedupeKey");
  expect(view).not.toHaveProperty("version");
});

test("a summary is one row: who raised it and how many asks it holds", () => {
  expect(toSummary(EVENT, { orchestrator: "main", agent: "lane" })).toEqual({
    id: "ev_1",
    kind: "permission",
    priority: 2,
    state: "open",
    title: "Run rm",
    from: "main / lane",
    createdAt: 2,
    asks: 1,
    plan: null,
  });
  expect(sourceLabel({ orchestrator: "main", agent: null })).toBe("main");
});

test("blocks that no longer parse read as none", () => {
  expect(blocksOf(EVENT)).toHaveLength(1);
  expect(blocksOf({ blocks: [{ type: "poem" }] })).toEqual([]);
});

test("the context of an event is its first text block, else its line", () => {
  const withText = {
    ...EVENT,
    blocks: [
      { type: "code", text: "x" },
      { type: "text", text: "why" },
    ],
  };

  expect(contextOf(withText)).toBe("why");
  expect(contextOf(EVENT)).toBe("wants to delete");
});
