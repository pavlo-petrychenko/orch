import { describe, expect, test } from "bun:test";

import {
  checkSocketPath,
  expandHome,
  isWithin,
  joinAbs,
  orchPaths,
  parentDir,
  resolveOrchHome,
  resolveUserPath,
  tryAbsPath,
} from "./paths.utils.ts";

function abs(raw: string) {
  const path = tryAbsPath(raw);
  if (path === null) throw new Error(`not absolute: ${raw}`);
  return path;
}

describe("tryAbsPath", () => {
  test("rejects a relative path", () => {
    expect(tryAbsPath("a/b")).toBeNull();
    expect(tryAbsPath("")).toBeNull();
  });

  test("normalizes dots and repeated slashes", () => {
    expect(tryAbsPath("/a//b/./c/../d/")).toBe(abs("/a/b/d"));
    expect(tryAbsPath("/../..")).toBe(abs("/"));
  });
});

describe("joinAbs and parentDir", () => {
  test("join appends segments and stays normalized", () => {
    expect(joinAbs(abs("/home/x"), "a", "../b")).toBe(abs("/home/x/b"));
  });

  test("the parent of a top-level path and of root is root", () => {
    expect(parentDir(abs("/home/x"))).toBe(abs("/home"));
    expect(parentDir(abs("/home"))).toBe(abs("/"));
    expect(parentDir(abs("/"))).toBe(abs("/"));
  });
});

describe("expandHome", () => {
  const home = abs("/Users/t");

  test("expands ~ and ~/x only", () => {
    expect(expandHome("~", home)).toBe("/Users/t");
    expect(expandHome("~/x", home)).toBe("/Users/t/x");
    expect(expandHome("~x", home)).toBe("~x");
    expect(expandHome("/abs", home)).toBe("/abs");
  });
});

describe("resolveOrchHome", () => {
  const home = abs("/Users/t");

  test("defaults to <home>/.orch", () => {
    expect(resolveOrchHome(undefined, home)).toEqual({
      ok: true,
      value: abs("/Users/t/.orch"),
    });
    expect(resolveOrchHome("", home)).toEqual({ ok: true, value: abs("/Users/t/.orch") });
  });

  test("ORCH_HOME overrides, with ~ expanded", () => {
    expect(resolveOrchHome("/tmp/x", home)).toEqual({ ok: true, value: abs("/tmp/x") });
    expect(resolveOrchHome("~/o", home)).toEqual({ ok: true, value: abs("/Users/t/o") });
  });

  test("a relative ORCH_HOME is refused", () => {
    const result = resolveOrchHome("rel", home);
    expect(result.ok).toBe(false);
  });
});

describe("orchPaths and checkSocketPath", () => {
  test("lays every file out under the home", () => {
    const paths = orchPaths(abs("/h"));
    expect(paths).toEqual({
      home: abs("/h"),
      config: abs("/h/config.toml"),
      socket: abs("/h/orch.sock"),
      lock: abs("/h/orchd.pid"),
      db: abs("/h/orch.db"),
      log: abs("/h/orch.log"),
      spool: abs("/h/spool"),
      images: abs("/h/images"),
      ui: abs("/h/ui"),
      install: abs("/h/install"),
      installRecord: abs("/h/install.json"),
    });
  });

  test("a socket path over the OS limit is refused with the reason", () => {
    const long = abs(`/${"a".repeat(120)}/orch.sock`);
    const result = checkSocketPath(long);
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.error).toContain("shorter ORCH_HOME");
    expect(checkSocketPath(abs("/tmp/o/orch.sock")).ok).toBe(true);
  });
});

test("a user path expands ~ and must be absolute; within means the root or below it", () => {
  const home = tryAbsPath("/Users/p");
  if (home === null) throw new Error("not absolute");

  expect(String(resolveUserPath(" ~/code/acme/ ", home))).toBe("/Users/p/code/acme");
  expect(resolveUserPath("relative/x", home)).toBeNull();
  expect(isWithin("/ws/repo", "/ws")).toBe(true);
  expect(isWithin("/ws", "/ws/")).toBe(true);
  expect(isWithin("/wsx/repo", "/ws")).toBe(false);
});
