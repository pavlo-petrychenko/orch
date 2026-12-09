import { expect, test } from "bun:test";

import { ToolCallInputSchema, TranscriptLineSchema } from "./transcriptLine.schema.ts";

test("a transcript line keeps its content blocks; string content is allowed", () => {
  const line = TranscriptLineSchema.parse({
    timestamp: "2026-12-07T10:00:00Z",
    message: { content: [{ type: "tool_use", id: "tu1", name: "Bash", input: {} }] },
    extra: true,
  });
  expect(line.message?.content).toHaveLength(1);
  expect(TranscriptLineSchema.safeParse({ message: { content: "hi" } }).success).toBe(
    true,
  );
  expect(ToolCallInputSchema.parse({ run_in_background: true }).run_in_background).toBe(
    true,
  );
});
