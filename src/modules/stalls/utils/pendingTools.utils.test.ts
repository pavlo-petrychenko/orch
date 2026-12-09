import { expect, test } from "bun:test";

import type { JsonRecord } from "@/core/types/json.typedefs.ts";

import { pendingCalls, stalledCalls } from "./pendingTools.utils.ts";

const T = Date.parse("2026-12-07T10:00:00Z");
const MIN = 60_000;

function line(minute: number, content: unknown[]): string {
  return JSON.stringify({
    timestamp: new Date(T + minute * MIN).toISOString(),
    message: { role: "assistant", content },
  });
}

const use = (id: string, name: string, input: JsonRecord = {}) => ({
  type: "tool_use",
  id,
  name,
  input,
});
const result = (id: string) => ({ type: "tool_result", tool_use_id: id, content: "ok" });

/** A main transcript: a Bash that returned, a Bash that never did, a subagent and a
 * monitor (never stalls), a background shell, and noise a parser must survive. */
const MAIN = [
  line(0, [use("tu1", "Bash", { command: "ls" })]),
  JSON.stringify({
    timestamp: new Date(T).toISOString(),
    message: { content: [result("tu1")] },
  }),
  line(1, [use("tu2", "Bash", { command: "npm install" })]),
  line(1, [use("tu3", "Agent", { description: "lane" })]),
  line(2, [use("tu4", "Monitor", {})]),
  line(2, [use("tu5", "Bash", { command: "sleep 900", run_in_background: true })]),
  line(3, [{ type: "text", text: "hi" }]),
  JSON.stringify({ message: { content: [use("tu6", "Bash")] } }),
  JSON.stringify({ message: { content: "plain" } }),
  "not json",
  "",
].join("\n");

const SUBAGENT = [
  line(5, [use("tu7", "mcp__x__ask", { description: "remote call" })]),
].join("\n");

test("pending calls skip results, subagents, monitors, background calls and undated lines", () => {
  expect(
    pendingCalls({ path: "/p/s1.jsonl", text: MAIN }).map((call) => call.toolUseId),
  ).toEqual(["tu2"]);
});

test("a call stalls at stall_min minutes, across the session's files, oldest first", () => {
  const files = [
    { path: "/p/s1.jsonl", text: MAIN },
    { path: "/p/s1/subagents/agent-a.jsonl", text: SUBAGENT },
  ];

  expect(stalledCalls(files, T + 12 * MIN, 12)).toEqual([]);
  expect(stalledCalls(files, T + 17 * MIN, 12)).toEqual([
    {
      toolUseId: "tu2",
      file: "s1.jsonl",
      toolName: "Bash",
      minutes: 16,
      what: "npm install",
    },
    {
      toolUseId: "tu7",
      file: "agent-a.jsonl",
      toolName: "mcp__x__ask",
      minutes: 12,
      what: "remote call",
    },
  ]);
});
