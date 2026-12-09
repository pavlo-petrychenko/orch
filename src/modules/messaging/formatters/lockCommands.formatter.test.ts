import { expect, test } from "bun:test";

import {
  formatLockAcquire,
  formatLockRelease,
  lockAcquireArgs,
  lockReleaseArgs,
} from "./lockCommands.formatter.ts";

test("acquire takes the name, a reason and a ttl, in any order", () => {
  const expected = {
    ok: true as const,
    value: { name: "prod", reason: "deploy the API", ttl: "30m" },
  };

  expect(lockAcquireArgs(["prod", "--reason", "deploy the API", "--ttl", "30m"])).toEqual(
    expected,
  );
  expect(lockAcquireArgs(["--ttl", "30m", "--reason", "deploy the API", "prod"])).toEqual(
    expected,
  );
});

test("acquire without a name, a reason or a ttl shows the usage", () => {
  for (const tokens of [
    ["--reason", "x", "--ttl", "5m"],
    ["prod", "--ttl", "5m"],
    ["prod", "--reason", "x"],
  ]) {
    expect(lockAcquireArgs(tokens)).toEqual({
      ok: false,
      error: { message: 'usage: orch lock acquire <name> --reason "<why>" --ttl <30m>' },
    });
  }
});

test("release takes exactly one name", () => {
  expect(lockReleaseArgs(["prod"])).toEqual({ ok: true, value: { name: "prod" } });
  expect(lockReleaseArgs([]).ok).toBe(false);
  expect(lockReleaseArgs(["prod", "stage"]).ok).toBe(false);
});

test("golden: the answers are the status and the message", () => {
  expect(
    formatLockAcquire({
      name: "prod",
      status: "queued",
      holder: "lane",
      position: 1,
      expiresAt: 1,
      message: "you are number 1 in line",
    }),
  ).toEqual(["queued: you are number 1 in line"]);
  expect(
    formatLockRelease({
      name: "prod",
      status: "released",
      holder: null,
      message: 'lock "prod" released; it is free',
    }),
  ).toEqual(['lock "prod" released; it is free']);
});
