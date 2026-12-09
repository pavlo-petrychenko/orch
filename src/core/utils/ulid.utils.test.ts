import { expect, test } from "bun:test";

import { encodeUlid, isUlid } from "./ulid.utils.ts";

const ZEROS = new Uint8Array(10);

test("the time part encodes the millisecond epoch in Crockford base32", () => {
  expect(encodeUlid(0, ZEROS)).toBe("00000000000000000000000000");
  expect(encodeUlid(1, ZEROS)).toBe("00000000010000000000000000");
  expect(encodeUlid(1_700_000_000_000, ZEROS).slice(0, 10)).toBe("01HF7YAT00");
});

test("the random part uses all 80 bits", () => {
  const ones = new Uint8Array(10).fill(255);
  expect(encodeUlid(0, ones)).toBe("0000000000ZZZZZZZZZZZZZZZZ");
});

test("ids sort by the time they are made", () => {
  const earlier = encodeUlid(1_000, ZEROS);
  const later = encodeUlid(2_000, ZEROS);
  expect(earlier < later).toBe(true);
});

test("a wrong amount of randomness is a programming error", () => {
  expect(() => encodeUlid(0, new Uint8Array(3))).toThrow("10 random bytes");
});

test("isUlid accepts what encodeUlid makes and nothing else", () => {
  expect(isUlid(encodeUlid(1_700_000_000_000, ZEROS))).toBe(true);
  expect(isUlid("nope")).toBe(false);
  expect(isUlid("8ZZZZZZZZZZZZZZZZZZZZZZZZZ")).toBe(false);
});
