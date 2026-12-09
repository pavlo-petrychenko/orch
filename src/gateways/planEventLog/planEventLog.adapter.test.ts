import { afterEach, expect, test } from "bun:test";
import { appendFileSync, renameSync, writeFileSync } from "node:fs";

import { joinAbs } from "@/core/utils/paths.utils.ts";
import { createTempDir, type TempDir } from "@/testing/utils/tempDir.utils.ts";

import { PlanEventLogAdapter } from "./planEventLog.adapter.ts";

let tempDir: TempDir | null = null;

afterEach(() => {
  tempDir?.remove();
  tempDir = null;
});

function setup() {
  tempDir = createTempDir("orch-planlog");
  return { log: new PlanEventLogAdapter(), root: tempDir.path };
}

test("a file that is not there reads as null, not as an error", async () => {
  const { log, root } = setup();

  expect(await log.read(joinAbs(root, "events.jsonl"), 0)).toEqual({
    ok: true,
    value: null,
  });
});

test("a read gives the text from the offset on, the size and an id that stays", async () => {
  const { log, root } = setup();
  const file = joinAbs(root, "events.jsonl");
  writeFileSync(file, '{"a":1}\n{"b":2}\n');

  const whole = await log.read(file, 0);
  const rest = await log.read(file, 8);

  expect(whole.ok && whole.value?.text).toBe('{"a":1}\n{"b":2}\n');
  expect(rest.ok && rest.value?.text).toBe('{"b":2}\n');
  expect(rest.ok && rest.value?.size).toBe(16);
  expect(whole.ok && whole.value?.fileId).toBe(rest.ok ? rest.value?.fileId : "");
});

test("an offset past the end reads nothing and still says how big the file is", async () => {
  const { log, root } = setup();
  const file = joinAbs(root, "events.jsonl");
  writeFileSync(file, "x\n");

  const read = await log.read(file, 100);

  expect(read.ok && read.value).toMatchObject({ text: "", size: 2 });
});

test("a file moved over the old one has another id, even when it is longer", async () => {
  const { log, root } = setup();
  const file = joinAbs(root, "events.jsonl");
  writeFileSync(file, "old\n");
  const before = await log.read(file, 0);
  writeFileSync(joinAbs(root, "next.jsonl"), "a much longer new file\n");
  renameSync(joinAbs(root, "next.jsonl"), file);

  const after = await log.read(file, 0);

  expect(before.ok && after.ok && before.value?.fileId !== after.value?.fileId).toBe(
    true,
  );
});

test("watching tells of an append, and stops when told to", async () => {
  const { log, root } = setup();
  const file = joinAbs(root, "events.jsonl");
  writeFileSync(file, "");
  let changes = 0;
  const stop = log.watch(file, () => {
    changes += 1;
  });

  appendFileSync(file, "line\n");
  await Bun.sleep(150);
  const seen = changes;
  stop();
  appendFileSync(file, "line\n");
  await Bun.sleep(150);

  expect(seen).toBeGreaterThan(0);
  expect(changes).toBe(seen);
});

test("watching a folder that does not exist does nothing and does not throw", () => {
  const { log, root } = setup();

  const stop = log.watch(joinAbs(root, "missing", "events.jsonl"), () => undefined);

  expect(() => stop()).not.toThrow();
});
