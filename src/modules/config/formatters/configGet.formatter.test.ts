import { expect, test } from "bun:test";

import { configGetArgs, formatConfigGet } from "./configGet.formatter.ts";

test("config get takes an optional path", () => {
  expect(configGetArgs([])).toEqual({ ok: true, value: {} });
  expect(configGetArgs(["wakes"])).toEqual({ ok: true, value: { path: "wakes" } });
  expect(configGetArgs(["a", "b"]).ok).toBe(false);
});

test("a key prints as one line, a section as JSON", () => {
  expect(formatConfigGet({ path: "timers.tick_s", value: 5 })).toEqual([
    "timers.tick_s = 5",
  ]);
  expect(formatConfigGet({ path: "timers", value: { tick_s: 5 } })).toEqual([
    "{",
    '  "tick_s": 5',
    "}",
  ]);
});
