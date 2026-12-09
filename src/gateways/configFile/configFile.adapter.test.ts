import { afterEach, describe, expect, test } from "bun:test";

import { defaultConfig } from "@/core/utils/config.utils.ts";
import { joinAbs } from "@/core/utils/paths.utils.ts";
import { FsAdapter } from "@/gateways/fs/fs.adapter.ts";
import { createTempDir, type TempDir } from "@/testing/utils/tempDir.utils.ts";

import { ConfigFileAdapter } from "./configFile.adapter.ts";

let tempDir: TempDir | null = null;

afterEach(() => {
  tempDir?.remove();
  tempDir = null;
});

function setup(contents: string | null) {
  tempDir = createTempDir("orch-cfg");
  const path = joinAbs(tempDir.path, "config.toml");
  const fs = new FsAdapter();
  const ready = contents === null ? Promise.resolve() : fs.writeFile(path, contents);
  return { path, adapter: new ConfigFileAdapter(fs, path), ready };
}

describe("ConfigFileAdapter", () => {
  test("a missing file is the default config", async () => {
    const { adapter } = setup(null);
    expect(await adapter.load()).toEqual({ ok: true, value: defaultConfig() });
  });

  test("a file in ORCH_HOME is read and validated", async () => {
    const { adapter, ready } = setup('[log]\nlevel = "debug"\n');
    await ready;

    const loaded = await adapter.load();

    expect(loaded.ok ? loaded.value.log.level : null).toBe("debug");
  });

  test("an invalid file is an error that names the file and the key", async () => {
    const { adapter, path, ready } = setup('[log]\nlevel = "loud"\n');
    await ready;

    const loaded = await adapter.load();

    expect(loaded.ok).toBe(false);
    expect(loaded.ok ? "" : loaded.error).toContain(path);
    expect(loaded.ok ? "" : loaded.error).toContain("log.level");
  });

  test("reports its path", () => {
    const { adapter, path } = setup(null);
    expect(adapter.path()).toBe(path);
  });
});
