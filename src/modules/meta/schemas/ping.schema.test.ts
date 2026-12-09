import { expect, test } from "bun:test";

import { PingInputSchema, PingOutputSchema } from "./ping.schema.ts";

test("ping takes no arguments", () => {
  expect(PingInputSchema.safeParse({}).success).toBe(true);
  expect(PingInputSchema.safeParse({ extra: 1 }).success).toBe(false);
});

test("a ping answer carries the daemon's identity", () => {
  const answer = {
    pong: true,
    version: "0.1.0",
    protocol: 1,
    pid: 10,
    uptimeMs: 5,
    startedAtMs: 1,
  };
  expect(PingOutputSchema.safeParse(answer).success).toBe(true);
  expect(PingOutputSchema.safeParse({ ...answer, pong: false }).success).toBe(false);
  expect(PingOutputSchema.safeParse({ ...answer, uptimeMs: -1 }).success).toBe(false);
});
