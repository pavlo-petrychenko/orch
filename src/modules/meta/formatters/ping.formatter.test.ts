import { expect, test } from "bun:test";

import { formatPing } from "./ping.formatter.ts";

const BASE = {
  pong: true,
  version: "0.1.0",
  protocol: 1,
  pid: 9,
  startedAtMs: 0,
} as const;

test("prints the version, the uptime and the pid on one line", () => {
  expect(formatPing({ ...BASE, uptimeMs: 4_000 })).toEqual([
    "orchd 0.1.0 up 4s (pid 9, protocol 1)",
  ]);
});

test("the uptime grows its units: minutes, then hours", () => {
  expect(formatPing({ ...BASE, uptimeMs: 125_000 })[0]).toContain("up 2m 5s");
  expect(formatPing({ ...BASE, uptimeMs: 3_725_000 })[0]).toContain("up 1h 2m 5s");
});
