import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { WakeAckOperation } from "./wakeAck.operation.ts";

test("wake_ack is the CLI command wake_ack and the MCP tool orch_wake_ack", () => {
  const [descriptor] = createRegistry([WakeAckOperation], []).operations;

  expect(descriptor?.name).toBe("wakes.ack");
  expect(descriptor?.surfaces).toEqual(["cli", "rpc", "mcp"]);
  expect(descriptor?.cli?.path).toEqual(["wake_ack"]);
  expect(descriptor?.mcp?.toolName).toBe("orch_wake_ack");
});
