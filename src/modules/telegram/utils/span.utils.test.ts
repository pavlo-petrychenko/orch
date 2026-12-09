import { expect, test } from "bun:test";

import { compactSpan, plainSpan } from "./span.utils.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

test("a wait is short, and drops the part that is zero", () => {
  expect(compactSpan(20_000)).toBe("<1m");
  expect(compactSpan(6 * MINUTE)).toBe("6m");
  expect(compactSpan(2 * HOUR)).toBe("2h");
  expect(compactSpan(2 * HOUR + 30 * MINUTE)).toBe("2h 30m");
  expect(compactSpan(27 * HOUR)).toBe("1d 3h");
  expect(compactSpan(48 * HOUR)).toBe("2d");
});

test("the same wait inside a sentence", () => {
  expect(plainSpan(20_000)).toBe("1 min");
  expect(plainSpan(6 * MINUTE)).toBe("6 min");
  expect(plainSpan(2 * HOUR)).toBe("2 h");
  expect(plainSpan(2 * HOUR + 30 * MINUTE)).toBe("2 h 30 min");
  expect(plainSpan(27 * HOUR)).toBe("1 d 3 h");
});
