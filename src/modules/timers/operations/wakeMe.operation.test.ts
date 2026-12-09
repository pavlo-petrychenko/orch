import { expect, test } from "bun:test";

import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { createRegistry } from "@/core/utils/registry.utils.ts";

import { WakeMeOperation } from "./wakeMe.operation.ts";

test("wake_me is a CLI command, an RPC method and the MCP tool orch_wake_me for every scope", () => {
  const [descriptor] = createRegistry([WakeMeOperation], []).operations;

  expect(descriptor?.name).toBe("timers.wake_me");
  expect(descriptor?.surfaces).toEqual(["cli", "rpc", "mcp"]);
  expect(descriptor?.scopes).toEqual(CALLER_SCOPES);
  expect(descriptor?.cli?.path).toEqual(["wake_me"]);
  expect(descriptor?.mcp?.toolName).toBe("orch_wake_me");
});
