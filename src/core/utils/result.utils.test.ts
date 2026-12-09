import { expect, test } from "bun:test";

import { err, ok } from "./result.utils.ts";

test("ok wraps a value and err wraps an error", () => {
  expect(ok(1)).toEqual({ ok: true, value: 1 });
  expect(err("bad")).toEqual({ ok: false, error: "bad" });
});
