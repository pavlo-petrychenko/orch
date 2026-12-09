import { expect, test } from "bun:test";

import { isTaskNotification, questionText, toolSummary } from "./hookText.utils.ts";

test("a task notification is recognised by its prefix only", () => {
  expect(isTaskNotification("  <task-notification>\n<task-id>k1</task-id>")).toBe(true);
  expect(isTaskNotification("see <task-notification> above")).toBe(false);
});

test("questions are joined on one line, the header stands in for a missing question", () => {
  expect(
    questionText({
      questions: [{ question: "Which base?\nmaster or stack" }, { header: "Scope" }],
    }),
  ).toBe("Which base? master or stack / Scope");
  expect(questionText({ other: 1 })).toBe("(question)");
});

test("a tool summary is its command, file, URL or description, cut to 200 chars", () => {
  expect(toolSummary({ command: "ls -la", description: "list" })).toBe("ls -la");
  expect(toolSummary({ file_path: "/a/b.ts" })).toBe("/a/b.ts");
  expect(toolSummary("not an object")).toBe("");
  expect(toolSummary({ command: "x".repeat(300) })).toHaveLength(200);
});
