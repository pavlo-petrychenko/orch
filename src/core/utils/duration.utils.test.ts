import { describe, expect, test } from "bun:test";

import { formatDurationMs, parseDurationMs } from "./duration.utils.ts";

describe("parseDurationMs", () => {
  test("reads each unit, and a bare number as seconds", () => {
    expect(["250ms", "3s", "5m", "1.5h", "1d", "90"].map(parseDurationMs)).toEqual([
      { ok: true, value: 250 },
      { ok: true, value: 3000 },
      { ok: true, value: 300_000 },
      { ok: true, value: 5_400_000 },
      { ok: true, value: 86_400_000 },
      { ok: true, value: 90_000 },
    ]);
  });

  test("anything else is an error that shows the accepted form", () => {
    const parsed = parseDurationMs("soon");
    expect(parsed.ok ? "" : parsed.error).toContain("use 30s, 5m, 2h or 1d");
    expect(parseDurationMs("-5m").ok).toBe(false);
  });
});

test("formatDurationMs keeps the two largest units", () => {
  expect([3000, 245_000, 240_000, 7_260_000, -5].map(formatDurationMs)).toEqual([
    "3s",
    "4m 5s",
    "4m",
    "2h 1m",
    "0s",
  ]);
});
