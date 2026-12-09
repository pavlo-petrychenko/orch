import { expect, test } from "bun:test";

import { parseConfigPath, readConfigPath, writeConfigPath } from "./configPath.utils.ts";

test("a path is section.key, one level deep", () => {
  expect(parseConfigPath("wakes.coalesce_s")).toEqual({
    ok: true,
    value: { section: "wakes", key: "coalesce_s" },
  });
  expect(
    ["wakes", "a.b.c", "Wakes.x", ""].map((path) => parseConfigPath(path).ok),
  ).toEqual([false, false, false, false]);
});

test("reads a section or a key, and writes or removes a key without touching the input", () => {
  const config = { wakes: { coalesce_s: 5 }, log: "x" };

  expect(readConfigPath(config, "wakes")).toEqual({ coalesce_s: 5 });
  expect(readConfigPath(config, "wakes.coalesce_s")).toBe(5);
  expect(readConfigPath(config, "wakes.nope")).toBeUndefined();
  expect(readConfigPath(config, "a.b.c")).toBeUndefined();
  expect(readConfigPath(config, "log.level")).toBeUndefined();
  expect(writeConfigPath(config, { section: "wakes", key: "coalesce_s" }, 9)).toEqual({
    wakes: { coalesce_s: 9 },
    log: "x",
  });
  expect(writeConfigPath(config, { section: "wakes", key: "coalesce_s" }, null)).toEqual({
    wakes: {},
    log: "x",
  });
  expect(config.wakes.coalesce_s).toBe(5);
});
