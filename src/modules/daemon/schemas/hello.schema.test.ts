import { expect, test } from "bun:test";

import { HelloInputSchema, HelloOutputSchema } from "./hello.schema.ts";

const HELLO = {
  protocol: 1,
  client: "cli",
  scope: "person",
  terminalId: null,
  version: "0.1.0",
};

test("a hello names the protocol, the client kind, the scope and the terminal", () => {
  expect(HelloInputSchema.safeParse(HELLO).success).toBe(true);
  expect(HelloInputSchema.safeParse({ ...HELLO, scope: "root" }).success).toBe(false);
  expect(HelloInputSchema.safeParse({ ...HELLO, client: "web" }).success).toBe(false);
  expect(HelloInputSchema.safeParse({ ...HELLO, terminalId: "" }).success).toBe(false);
});

test("the answer carries the daemon's protocol, version and pid", () => {
  expect(
    HelloOutputSchema.safeParse({ protocol: 1, daemonVersion: "0.1.0", pid: 5 }).success,
  ).toBe(true);
});
