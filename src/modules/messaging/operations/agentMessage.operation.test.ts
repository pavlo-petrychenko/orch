import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { AgentMessageOperation } from "./agentMessage.operation.ts";

test("agent_message is one declaration for the CLI, the RPC and the MCP tool", () => {
  const [descriptor] = createRegistry([AgentMessageOperation], []).operations;

  expect(descriptor?.name.startsWith("messaging.")).toBe(true);
  expect(descriptor?.surfaces).toEqual(["cli", "rpc", "mcp"]);
  expect(descriptor?.mcp?.toolName).toBe("agent_message");
  expect(descriptor?.cli?.path).toEqual(["message"]);
});

test("the CLI takes the target, then the words with or without quotes", () => {
  const [descriptor] = createRegistry([AgentMessageOperation], []).operations;

  expect(descriptor?.cli?.parseArgs(["api", "schema", "is", "ready"])).toEqual({
    ok: true,
    value: { to: "api", text: "schema is ready" },
  });
  expect(descriptor?.cli?.parseArgs(["api"]).ok).toBe(false);
});
