import { expect, test } from "bun:test";

import {
  AskUserQuestionInputSchema,
  BashInputSchema,
  ToolSummaryInputSchema,
} from "./toolInput.schema.ts";

test("tool inputs keep unknown fields and refuse a wrong type", () => {
  expect(BashInputSchema.parse({ command: "ls", id: "r" })).toEqual({
    command: "ls",
    id: "r",
  });
  expect(BashInputSchema.safeParse({ command: 1 }).success).toBe(false);
  expect(
    AskUserQuestionInputSchema.safeParse({ questions: [{ question: "q" }] }).success,
  ).toBe(true);
  expect(ToolSummaryInputSchema.safeParse({ file_path: "/a" }).success).toBe(true);
});
