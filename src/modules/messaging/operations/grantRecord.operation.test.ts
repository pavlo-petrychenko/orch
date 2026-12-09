import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { GrantRecordOperation } from "./grantRecord.operation.ts";

test("grant_record is an RPC method and an MCP tool, and has no CLI form", () => {
  const [descriptor] = createRegistry([GrantRecordOperation], []).operations;

  expect(descriptor?.name.startsWith("messaging.")).toBe(true);
  expect(descriptor?.surfaces).toEqual(["rpc", "mcp"]);
  expect(descriptor?.mcp?.toolName).toBe("orch_grant_record");
  expect(descriptor?.cli).toBeNull();
});
