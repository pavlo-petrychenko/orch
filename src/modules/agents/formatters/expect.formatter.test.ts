import { expect, test } from "bun:test";

import { expectArgs, formatExpect } from "./expect.formatter.ts";

test("expect needs --what and --by", () => {
  expect(expectArgs(["--what", "CTO review", "--by", "40m"])).toEqual({
    ok: true,
    value: { what: "CTO review", by: "40m" },
  });
  expect(expectArgs(["--by", "40m"]).ok).toBe(false);
  expect(expectArgs(["--what", "CI"]).ok).toBe(false);
  expect(expectArgs(["--what", "  ", "--by", "1h"]).ok).toBe(false);
});

test("the line says what the agent waits for and by when", () => {
  expect(
    formatExpect({ agent: "lane", what: "CI", by: Date.UTC(2026, 11, 7, 15, 0) }),
  ).toEqual(['lane: waiting for "CI" by 2026-12-07T15:00:00.000Z']);
});
