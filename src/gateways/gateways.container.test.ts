import { afterEach, expect, test } from "bun:test";

import { defaultConfig } from "@/core/utils/config.utils.ts";
import { joinAbs, orchPaths } from "@/core/utils/paths.utils.ts";
import { createTempDir, type TempDir } from "@/testing/utils/tempDir.utils.ts";

import { AppGateways } from "./gateways.container.ts";

let tempDir: TempDir | null = null;

afterEach(() => {
  tempDir?.remove();
  tempDir = null;
});

function build() {
  tempDir = createTempDir("orch-gw");
  const paths = orchPaths(tempDir.path);
  return { paths, gateways: new AppGateways(paths, defaultConfig()) };
}

test("builds every real adapter for one home", () => {
  const { gateways } = build();

  for (const name of [
    "fs",
    "blobs",
    "clock",
    "env",
    "logger",
    "proc",
    "stdio",
    "rpcSocket",
    "configFile",
    "herdrCore",
    "telegramHttp",
  ]) {
    expect(Object.keys(gateways)).toContain(name);
  }
  expect(gateways.configFile.path()).toBe(gateways.configFile.path());
});

test("opening one database path twice gives the same handle, so a process never races itself", () => {
  const { gateways, paths } = build();

  const first = gateways.openDatabase(joinAbs(paths.home, "a.db"));
  const again = gateways.openDatabase(joinAbs(paths.home, "a.db"));
  const other = gateways.openDatabase(joinAbs(paths.home, "b.db"));

  expect(again).toBe(first);
  expect(other).not.toBe(first);
  first.close();
  other.close();
});
