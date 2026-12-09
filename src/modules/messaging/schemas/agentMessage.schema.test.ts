import { expect, test } from "bun:test";

import { AgentMessageInputSchema } from "./agentMessage.schema.ts";

test("a message needs a target and text, and text is bounded", () => {
  expect(AgentMessageInputSchema.safeParse({ to: "api", text: "hi" }).success).toBe(true);
  expect(AgentMessageInputSchema.safeParse({ to: "api", text: "" }).success).toBe(false);
  expect(AgentMessageInputSchema.safeParse({ to: "", text: "hi" }).success).toBe(false);
  expect(
    AgentMessageInputSchema.safeParse({ to: "api", text: "x".repeat(4001) }).success,
  ).toBe(false);
});

test("an unknown field is refused, so a typo cannot pass", () => {
  expect(
    AgentMessageInputSchema.safeParse({ to: "api", text: "hi", from: "x" }).success,
  ).toBe(false);
});
