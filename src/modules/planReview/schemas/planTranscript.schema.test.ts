import { expect, test } from "bun:test";

import { parseTranscriptEntry } from "./planTranscript.schema.ts";

test("a line is read as far as the reconcile needs it, and the rest passes through", () => {
  const entry = parseTranscriptEntry(
    JSON.stringify({
      type: "assistant",
      timestamp: "2026-12-07T15:37:34.466Z",
      uuid: "u",
      message: { content: [{ type: "tool_use", name: "Bash", input: { a: 1 } }] },
    }),
  );

  expect(entry).toMatchObject({
    type: "assistant",
    message: { content: [{ type: "tool_use", name: "Bash" }] },
  });
});

test("a typed prompt is a plain string", () => {
  const entry = parseTranscriptEntry(
    JSON.stringify({ type: "user", message: { content: "go on" } }),
  );

  expect(entry?.message?.content).toEqual([{ type: "text", text: "go on" }]);
});

test("the half line a tail starts with, and a line that is not an entry, are null", () => {
  expect(parseTranscriptEntry('ntent":"x"}}')).toBeNull();
  expect(parseTranscriptEntry('{"nothing":1}')).toBeNull();
  expect(parseTranscriptEntry("")).toBeNull();
});
