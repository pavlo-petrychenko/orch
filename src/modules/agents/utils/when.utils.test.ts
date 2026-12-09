import { expect, test } from "bun:test";

import { parseWhen } from "./when.utils.ts";

test("a duration counts from now, an ISO time is absolute, anything else is an error", () => {
  expect(parseWhen("30m", 1000)).toEqual({ ok: true, value: 1000 + 1_800_000 });
  expect(parseWhen("1970-01-01T00:01:00Z", 5)).toEqual({ ok: true, value: 60_000 });
  expect(parseWhen("soon", 0).ok).toBe(false);
});
