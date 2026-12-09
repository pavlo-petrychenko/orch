import { expect, test } from "bun:test";

import { lockExpectation } from "./lockExpectation.utils.ts";

test("a queued agent's expectation names the lock in quotes", () => {
  expect(lockExpectation("prod")).toBe('lock "prod"');
});
