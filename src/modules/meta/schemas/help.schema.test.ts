import { expect, test } from "bun:test";

import { HelpInputSchema, HelpOutputSchema } from "./help.schema.ts";

test("help takes no arguments", () => {
  expect(HelpInputSchema.safeParse({}).success).toBe(true);
  expect(HelpInputSchema.safeParse({ topic: "x" }).success).toBe(false);
});

test("help lists commands, transports and MCP tools", () => {
  const answer = {
    version: "0.1.0",
    commands: [{ usage: "ping", summary: "check" }],
    transports: [],
    mcpTools: [{ name: "orch_ping", description: "check" }],
  };
  expect(HelpOutputSchema.safeParse(answer).success).toBe(true);
  expect(
    HelpOutputSchema.safeParse({ ...answer, commands: [{ usage: "ping" }] }).success,
  ).toBe(false);
});
