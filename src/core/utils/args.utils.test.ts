import { describe, expect, test } from "bun:test";

import { flagValue, hasFlag, jsonOrString, noArgs, scanArgs } from "./args.utils.ts";

test("noArgs accepts nothing and names the first stray token", () => {
  expect(noArgs([])).toEqual({ ok: true, value: {} });
  expect(noArgs(["--x", "y"])).toEqual({
    ok: false,
    error: { message: "unexpected argument: --x" },
  });
});

test("flag helpers read tokens the way the CLI writes them", () => {
  const tokens = ["--name", "a", "--force"];

  expect(hasFlag(tokens, "--force")).toBe(true);
  expect(hasFlag(tokens, "--other")).toBe(false);
  expect(flagValue(tokens, "--name")).toBe("a");
  expect(flagValue(tokens, "--missing")).toBeNull();
  expect(flagValue(["--name"], "--name")).toBeNull();
});

describe("scanArgs", () => {
  const flags = [
    { name: "--name", takesValue: true },
    { name: "--force", takesValue: false },
  ];

  test("finds a help request in either spelling", () => {
    expect(scanArgs(["--help"], flags).wantsHelp).toBe(true);
    expect(scanArgs(["x", "-h"], flags).wantsHelp).toBe(true);
    expect(scanArgs(["x", "--force"], flags).wantsHelp).toBe(false);
  });

  test("names the first flag nobody declared", () => {
    expect(scanArgs(["--force", "--bogus", "--other"], flags).unknownFlag).toBe(
      "--bogus",
    );
    expect(scanArgs(["a", "--name", "n", "--force"], flags).unknownFlag).toBeNull();
  });

  test("the token after a value flag is its value, even when it looks like a flag", () => {
    expect(scanArgs(["--name", "--help"], flags)).toEqual({
      wantsHelp: false,
      unknownFlag: null,
    });
    expect(scanArgs(["--name", "--bogus"], flags).unknownFlag).toBeNull();
  });

  test("a lone dash and a negative number are operands", () => {
    expect(scanArgs(["-", "-5", "-0.5"], flags).unknownFlag).toBeNull();
  });
});

test("a text that parses as JSON is that JSON, any other text stays a string", () => {
  expect(["10", "[2,4]", "null", "true", '{"a":1}'].map(jsonOrString)).toEqual([
    10,
    [2, 4],
    null,
    true,
    { a: 1 },
  ]);
  expect(["09:30", "hello", "", "{broken"].map(jsonOrString)).toEqual([
    "09:30",
    "hello",
    "",
    "{broken",
  ]);
});
