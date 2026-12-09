import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { LockReleaseOperation } from "./lockRelease.operation.ts";

test("lock release is a two-word CLI command, an RPC method and an MCP tool", () => {
  const [descriptor] = createRegistry([LockReleaseOperation], []).operations;

  expect(descriptor?.surfaces).toEqual(["cli", "rpc", "mcp"]);
  expect(descriptor?.cli?.path).toEqual(["lock", "release"]);
  expect(descriptor?.mcp?.toolName).toBe("orch_lock_release");
  expect(descriptor?.cli?.parseArgs(["prod"])).toEqual({
    ok: true,
    value: { name: "prod" },
  });
});
