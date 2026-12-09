import { describe, expect, test } from "bun:test";

import type { JsonRecord, JsonValue } from "@/core/types/json.typedefs.ts";

import { transcriptActivity } from "./planTranscript.utils.ts";

const SINCE = Date.parse("2026-12-07T15:37:34.536Z");
const REVIEW = "16e21827";

function line(fields: JsonRecord): string {
  return JSON.stringify(fields);
}

function user(timestamp: string, content: JsonValue, extra: JsonRecord = {}) {
  return line({ type: "user", timestamp, message: { role: "user", content }, ...extra });
}

function tool(timestamp: string, name: string, extra: JsonRecord = {}) {
  return line({
    type: "assistant",
    timestamp,
    message: {
      role: "assistant",
      content: [
        { type: "text", text: "x" },
        { type: "tool_use", id: "t", name, input: {} },
      ],
    },
    ...extra,
  });
}

const CHECK = "mcp__apr__plan_review_check";
const call = (id: string, name: string, input: JsonRecord) =>
  line({
    type: "assistant",
    timestamp: "2026-12-07T15:37:36.108Z",
    message: { content: [{ type: "tool_use", id, name, input }] },
  });
const result = (id: string, text: string | readonly JsonRecord[]) =>
  user("2026-12-07T15:39:36.236Z", [
    { type: "tool_result", tool_use_id: id, content: text },
  ]);
const background = (task: string) =>
  `MCP tool "agent-plan-review/plan_review_check" is still running after 120s. It was moved to the background as task ${task} and keeps running.`;
const running = (...lines: string[]) =>
  transcriptActivity(lines.join("\n"), SINCE, REVIEW).checkRunning;

describe("transcriptActivity", () => {
  test("sees a typed prompt after the plan, and the last tool the agent called", () => {
    const text = [
      tool("2026-12-07T15:37:36.108Z", "mcp__apr__plan_review_check"),
      user("2026-12-07T18:02:55.505Z", "set yourself in review status"),
      tool("2026-12-07T18:02:58.657Z", "Bash"),
    ].join("\n");

    expect(transcriptActivity(text, SINCE, REVIEW)).toEqual({
      promptAt: Date.parse("2026-12-07T18:02:55.505Z"),
      lastTool: "Bash",
      checkRunning: false,
    });
  });

  test("no prompt after the plan: only the prompts before it are there", () => {
    const text = [
      user("2026-12-07T15:00:00.000Z", "plan this"),
      tool("2026-12-07T15:37:34.466Z", "mcp__apr__plan_review_check"),
    ].join("\n");

    expect(transcriptActivity(text, SINCE, REVIEW)).toEqual({
      promptAt: null,
      lastTool: "mcp__apr__plan_review_check",
      checkRunning: false,
    });
  });

  test("a tool result, a task notice, a command's output, an interrupt and a meta note are not prompts", () => {
    const after = "2026-12-07T16:00:00.000Z";
    const text = [
      user(after, [{ type: "tool_result", tool_use_id: "t", content: "ok" }]),
      user(after, "<task-notification><task-id>x</task-id></task-notification>"),
      user(after, [
        { type: "text", text: "<local-command-stdout>ok</local-command-stdout>" },
      ]),
      user(after, [{ type: "text", text: "[Request interrupted by user]" }]),
      user(after, "Stop hook feedback: waiting", { isMeta: true }),
      user(after, "   "),
    ].join("\n");

    expect(transcriptActivity(text, SINCE, REVIEW).promptAt).toBeNull();
  });

  test("a prompt with text blocks, as one with a pasted image has, counts", () => {
    const text = user("2026-12-07T16:00:00.000Z", [
      { type: "text", text: "look at this" },
      { type: "image", source: {} },
    ]);

    expect(transcriptActivity(text, SINCE, REVIEW).promptAt).toBe(
      Date.parse("2026-12-07T16:00:00.000Z"),
    );
  });

  test("a subagent's lines are not the agent's own", () => {
    const text = [
      tool("2026-12-07T15:37:36.108Z", "mcp__apr__plan_review_check"),
      user("2026-12-07T16:00:00.000Z", "inner prompt", { isSidechain: true }),
      tool("2026-12-07T16:00:01.000Z", "Bash", { isSidechain: true }),
    ].join("\n");

    expect(transcriptActivity(text, SINCE, REVIEW)).toEqual({
      promptAt: null,
      lastTool: "mcp__apr__plan_review_check",
      checkRunning: false,
    });
  });

  test("the half line a tail starts with, and an empty text, are skipped", () => {
    const text = ['ntent":"x"}}', tool("2026-12-07T15:37:36.108Z", "Read")].join("\n");

    expect(transcriptActivity(text, SINCE, REVIEW).lastTool).toBe("Read");
    expect(transcriptActivity("", SINCE, REVIEW)).toEqual({
      promptAt: null,
      lastTool: null,
      checkRunning: false,
    });
  });

  test("a prompt exactly at the plan's time is not after it", () => {
    expect(
      transcriptActivity(user("2026-12-07T15:37:34.536Z", "same instant"), SINCE, REVIEW)
        .promptAt,
    ).toBeNull();
  });

  describe("checkRunning", () => {
    test("a check for the review with no result yet is running", () => {
      expect(running(call("c1", CHECK, { reviewId: REVIEW }))).toBe(true);
    });

    test("a check that came back with a decision, or with a timeout, is not", () => {
      expect(
        running(call("c1", CHECK, { reviewId: REVIEW }), result("c1", "approved")),
      ).toBe(false);
    });

    test("a check that moved to the background runs until a notice or a TaskStop names its task; the result may be text blocks", () => {
      const started = [
        call("c1", CHECK, { reviewId: REVIEW }),
        result("c1", [{ type: "text", text: background("kx1") }]),
      ];

      expect(running(...started)).toBe(true);
      expect(
        running(
          ...started,
          user("2026-12-07T16:00:00.000Z", "<task-notification><task-id>kx1</task-id>"),
        ),
      ).toBe(false);
      expect(running(...started, call("s1", "TaskStop", { task_id: "kx1" }))).toBe(false);
      expect(
        running(
          ...started,
          user("2026-12-07T16:00:00.000Z", "<task-notification><task-id>other</task-id>"),
        ),
      ).toBe(true);
    });

    test("a check for another review is not this review's, and a submit with no result yet is running", () => {
      expect(running(call("c1", CHECK, { reviewId: "someone-else" }))).toBe(false);
      expect(running(call("s1", "mcp__apr__plan_review_submit", {}))).toBe(true);
      expect(running(call("b1", "Bash", {}))).toBe(false);
    });
  });
});
