import { afterEach, expect, test } from "bun:test";
import * as nodeFs from "node:fs/promises";

import { joinAbs, tryAbsPath } from "@/core/utils/paths.utils.ts";
import { createTempDir } from "@/testing/utils/tempDir.utils.ts";

import { ClaudeFilesAdapter, projectDirName } from "./claudeFiles.adapter.ts";

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

function home() {
  const temp = createTempDir("ocf");
  cleanups.push(temp.remove);
  return temp.path;
}

test("a session's transcripts are the main file and its subagents', recent ones only", async () => {
  const root = home();
  const session = joinAbs(root, "s1.jsonl");
  await nodeFs.writeFile(session, '{"a":1}\n');
  await nodeFs.mkdir(joinAbs(root, "s1", "subagents"), { recursive: true });
  await nodeFs.writeFile(joinAbs(root, "s1", "subagents", "x.jsonl"), "{}\n");
  await nodeFs.writeFile(joinAbs(root, "s1", "subagents", "notes.txt"), "no");
  const files = new ClaudeFilesAdapter(root);

  const found = await files.sessionTranscripts(session, 60_000);
  const none = await files.sessionTranscripts(joinAbs(root, "gone.jsonl"), 60_000);

  expect(found.ok ? found.value.map((file) => file.path.slice(root.length)) : []).toEqual(
    ["/s1.jsonl", "/s1/subagents/x.jsonl"],
  );
  expect(found.ok ? found.value[0]?.text : "").toBe('{"a":1}\n');
  expect(none).toEqual({ ok: true, value: [] });
});

test("the newest session of a folder, its tail, and an archive copy", async () => {
  const root = home();
  const cwd = tryAbsPath("/private/tmp/x.y");
  if (cwd === null) throw new Error("not absolute");
  const dir = joinAbs(root, ".claude", "projects", projectDirName(cwd));
  await nodeFs.mkdir(dir, { recursive: true });
  await nodeFs.writeFile(joinAbs(dir, "old.jsonl"), "old");
  await nodeFs.utimes(joinAbs(dir, "old.jsonl"), 1, 1);
  await nodeFs.writeFile(joinAbs(dir, "new.jsonl"), "abcdef");
  const files = new ClaudeFilesAdapter(root);

  const latest = await files.latestSession(cwd);
  const tail = await files.readTranscriptTail(joinAbs(dir, "new.jsonl"), 3);
  const copied = await files.archiveTranscript(
    joinAbs(dir, "new.jsonl"),
    joinAbs(root, "a", "b.jsonl"),
  );

  expect(projectDirName("/private/tmp/x.y")).toBe("-private-tmp-x-y");
  expect(latest.ok ? latest.value?.sessionId : null).toBe("new");
  expect(tail).toEqual({ ok: true, value: "def" });
  expect(copied.ok).toBe(true);
  expect(await nodeFs.readFile(joinAbs(root, "a", "b.jsonl"), "utf-8")).toBe("abcdef");
  expect((await files.latestSession(joinAbs(root, "nowhere"))).ok).toBe(true);
  expect((await files.readTranscriptTail(joinAbs(root, "nope"), 1)).ok).toBe(false);
});

test("a session's transcript is found by its folder and id, or is null", async () => {
  const root = home();
  const cwd = joinAbs(root, "work.d");
  const dir = joinAbs(root, ".claude", "projects", projectDirName(cwd));
  await nodeFs.mkdir(dir, { recursive: true });
  await nodeFs.writeFile(joinAbs(dir, "u1.jsonl"), "{}\n");
  const files = new ClaudeFilesAdapter(root);

  expect(await files.sessionTranscript(cwd, "u1")).toEqual({
    ok: true,
    value: joinAbs(dir, "u1.jsonl"),
  });
  expect(await files.sessionTranscript(cwd, "u2")).toEqual({ ok: true, value: null });
});
