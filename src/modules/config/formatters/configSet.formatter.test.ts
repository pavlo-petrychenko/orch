import { expect, test } from "bun:test";

import { configSetArgs, formatConfigSet } from "./configSet.formatter.ts";

test("a value is JSON when it parses, a string otherwise", () => {
  expect(
    ["10", "[2,4]", "null", "09:30", "true"].map((value) =>
      configSetArgs(["a.b", value]),
    ),
  ).toEqual([
    { ok: true, value: { path: "a.b", value: 10 } },
    { ok: true, value: { path: "a.b", value: [2, 4] } },
    { ok: true, value: { path: "a.b", value: null } },
    { ok: true, value: { path: "a.b", value: "09:30" } },
    { ok: true, value: { path: "a.b", value: true } },
  ]);
  expect(configSetArgs(["a.b"]).ok).toBe(false);
});

test("shows the new and the previous value", () => {
  expect(formatConfigSet({ path: "timers.tick_s", value: 2, previous: 5 })).toEqual([
    "timers.tick_s = 2 (was 5)",
  ]);
});
