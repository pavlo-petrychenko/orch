import { afterEach, expect, test } from "bun:test";
import { readdirSync } from "node:fs";

import { joinAbs } from "@/core/utils/paths.utils.ts";
import { createTempDir, type TempDir } from "@/testing/utils/tempDir.utils.ts";

import { BlobsAdapter } from "./blobs.adapter.ts";

let tempDir: TempDir | null = null;

afterEach(() => {
  tempDir?.remove();
  tempDir = null;
});

function setup() {
  tempDir = createTempDir("orch-blobs");
  return { blobs: new BlobsAdapter(), root: tempDir.path };
}

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 0xff]);

test("bytes written under a missing folder read back unchanged, and leave no temp file", async () => {
  const { blobs, root } = setup();
  const file = joinAbs(root, "images", "a.png");

  expect(await blobs.writeIfAbsent(file, PNG)).toBe(true);

  expect(await blobs.read(file, 1000)).toEqual({ ok: true, value: PNG });
  expect(readdirSync(joinAbs(root, "images"))).toEqual(["a.png"]);
});

test("writing a file that exists keeps it and says so", async () => {
  const { blobs, root } = setup();
  const file = joinAbs(root, "a.png");
  await blobs.writeIfAbsent(file, PNG);

  expect(await blobs.writeIfAbsent(file, new Uint8Array([9]))).toBe(false);

  expect(await blobs.read(file, 1000)).toEqual({ ok: true, value: PNG });
});

test("a file over the limit, or a missing one, is refused", async () => {
  const { blobs, root } = setup();
  const file = joinAbs(root, "a.png");
  await blobs.writeIfAbsent(file, PNG);

  const tooBig = await blobs.read(file, 4);
  const missing = await blobs.read(joinAbs(root, "none.png"), 4);

  expect(tooBig.ok ? "" : tooBig.error).toContain("over the 4 byte limit");
  expect(missing.ok).toBe(false);
  expect(missing.ok ? "" : missing.error).toContain("ENOENT");
});

test("the digest is the first 16 hex digits of the SHA-256, and base64 is standard", () => {
  const { blobs } = setup();
  const hello = new TextEncoder().encode("hello");

  expect(blobs.digest(hello)).toBe("2cf24dba5fb0a30e");
  expect(blobs.toBase64(hello)).toBe("aGVsbG8=");
});
