import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { AdminRebuildOperation } from "./adminRebuild.operation.ts";

test("admin rebuild is a person-only CLI and RPC command, not an MCP tool", () => {
  const [descriptor] = createRegistry([AdminRebuildOperation], []).operations;

  expect(descriptor?.name).toBe("admin.rebuild");
  expect(descriptor?.surfaces).toEqual(["cli", "rpc"]);
  expect(descriptor?.scopes).toEqual(["person"]);
  expect(descriptor?.cli?.path).toEqual(["admin", "rebuild"]);
  expect(descriptor?.mcp).toBeNull();
});
