import { afterEach, describe, expect, test } from "bun:test";
import { statSync } from "node:fs";

import { joinAbs } from "@/core/utils/paths.utils.ts";
import { createTempDir, type TempDir } from "@/testing/utils/tempDir.utils.ts";

import { FsAdapter } from "./fs.adapter.ts";

let tempDir: TempDir | null = null;

afterEach(() => {
  tempDir?.remove();
  tempDir = null;
});

function setup() {
  tempDir = createTempDir("orch-fs");
  return { fs: new FsAdapter(), root: tempDir.path };
}

describe("FsAdapter", () => {
  test("write, append and read round-trip UTF-8 text", async () => {
    const { fs, root } = setup();
    const file = joinAbs(root, "a.txt");

    await fs.writeFile(file, "héllo");
    await fs.appendFile(file, " world");

    expect(await fs.readFile(file)).toBe("héllo world");
  });

  test("writeExclusive creates a file once and refuses to overwrite it", async () => {
    const { fs, root } = setup();
    const file = joinAbs(root, "lock");

    expect(await fs.writeExclusive(file, "first")).toBe(true);
    expect(await fs.writeExclusive(file, "second")).toBe(false);
    expect(await fs.readFile(file)).toBe("first");
  });

  test("writeExclusive reports a real error instead of swallowing it", async () => {
    const { fs, root } = setup();
    const file = joinAbs(root, "missing-dir", "lock");

    await expect(fs.writeExclusive(file, "x")).rejects.toThrow();
  });

  test("mkdir is recursive and idempotent, and readDir lists names", async () => {
    const { fs, root } = setup();
    const nested = joinAbs(root, "a", "b");

    await fs.mkdir(nested);
    await fs.mkdir(nested);
    await fs.writeFile(joinAbs(nested, "f"), "");

    expect(await fs.readDir(joinAbs(root, "a"))).toEqual(["b"]);
    expect(await fs.readDir(nested)).toEqual(["f"]);
  });

  test("stat describes a file and a directory, and exists agrees", async () => {
    const { fs, root } = setup();
    const file = joinAbs(root, "f");
    await fs.writeFile(file, "abc");

    expect(await fs.stat(file)).toMatchObject({
      size: 3,
      isFile: true,
      isDirectory: false,
    });
    expect(await fs.stat(root)).toMatchObject({ isFile: false, isDirectory: true });
    expect(await fs.exists(file)).toBe(true);
    expect(await fs.exists(joinAbs(root, "nope"))).toBe(false);
  });

  test("rename moves a file and remove deletes trees and tolerates a missing path", async () => {
    const { fs, root } = setup();
    const from = joinAbs(root, "a");
    const to = joinAbs(root, "b");
    await fs.writeFile(from, "x");

    await fs.rename(from, to);
    expect(await fs.exists(from)).toBe(false);
    expect(await fs.readFile(to)).toBe("x");

    await fs.remove(root);
    await fs.remove(root);
    expect(await fs.exists(root)).toBe(false);
  });

  test("chmod changes the mode", async () => {
    const { fs, root } = setup();
    const file = joinAbs(root, "f");
    await fs.writeFile(file, "");

    await fs.chmod(file, 0o600);

    expect(statSync(file).mode % 0o1000).toBe(0o600);
  });

  test("symlink makes a link readLink reads back; a plain file or a missing path is null", async () => {
    const { fs, root } = setup();
    const target = joinAbs(root, "target");
    const link = joinAbs(root, "link");
    await fs.writeFile(target, "x");

    await fs.symlink(target, link);

    expect(await fs.readLink(link)).toBe(String(target));
    expect(await fs.readLink(target)).toBeNull();
    expect(await fs.readLink(joinAbs(root, "nope"))).toBeNull();
    expect(fs.symlink(target, link)).rejects.toThrow();
    await fs.remove(link);
    expect(await fs.exists(target)).toBe(true);
  });
});
