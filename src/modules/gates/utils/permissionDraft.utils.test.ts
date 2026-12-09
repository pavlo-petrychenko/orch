import { expect, test } from "bun:test";

import {
  MAX_CODE_CHARS,
  MAX_TITLE_CHARS,
} from "@/modules/gates/constants/gates.constants.ts";

import { permissionDraft } from "./permissionDraft.utils.ts";

const SUGGESTION = { type: "addRules", rules: [{ toolName: "Bash" }] };

test("a Bash prompt is a P1 permission whose one block is the exact command", () => {
  const draft = permissionDraft(
    {
      toolName: "Bash",
      toolInput: { command: "rm -rf build && bun run build", description: "clean" },
      suggestions: [SUGGESTION],
    },
    "lane",
  );

  expect(draft).toEqual({
    kind: "permission",
    priority: 1,
    title: "Bash: rm -rf build && bun run build",
    line: "lane asks to use Bash",
    blocks: [
      { type: "code", title: "Bash", lang: "sh", text: "rm -rf build && bun run build" },
    ],
    dedupeKey: null,
    permission: {
      toolName: "Bash",
      toolInput: { command: "rm -rf build && bun run build", description: "clean" },
      suggestions: [SUGGESTION],
    },
  });
});

test("another tool shows its whole input as JSON, titled by what it touches", () => {
  const draft = permissionDraft(
    {
      toolName: "Write",
      toolInput: { file_path: "/p/out.txt", content: "x" },
      suggestions: [],
    },
    "lane",
  );

  expect(draft.title).toBe("Write: /p/out.txt");
  expect(draft.blocks).toEqual([
    {
      type: "code",
      title: "Write",
      lang: "json",
      text: JSON.stringify({ file_path: "/p/out.txt", content: "x" }, null, 2),
    },
  ]);
});

test("a call with nothing to summarise is titled by its tool; a huge call is cut", () => {
  const bare = permissionDraft(
    { toolName: "Task", toolInput: null, suggestions: [] },
    "lane",
  );
  const huge = permissionDraft(
    { toolName: "Bash", toolInput: { command: "x".repeat(10_000) }, suggestions: [] },
    "lane",
  );

  expect(bare.title).toBe("Task");
  expect(bare.blocks).toEqual([
    { type: "code", title: "Task", lang: "json", text: "null" },
  ]);
  expect(huge.title).toHaveLength(MAX_TITLE_CHARS);
  expect(huge.title.endsWith("…")).toBe(true);
  expect(huge.blocks).toEqual([
    { type: "code", title: "Bash", lang: "sh", text: "x".repeat(MAX_CODE_CHARS) },
  ]);
});
