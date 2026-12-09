import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { LockAcquireOperation } from "./lockAcquire.operation.ts";

test("lock acquire is a two-word CLI command, an RPC method and an MCP tool", () => {
  const [descriptor] = createRegistry([LockAcquireOperation], []).operations;

  expect(descriptor?.surfaces).toEqual(["cli", "rpc", "mcp"]);
  expect(descriptor?.cli?.path).toEqual(["lock", "acquire"]);
  expect(descriptor?.mcp?.toolName).toBe("orch_lock_acquire");
});

test("the CLI needs the name, a reason and a ttl", () => {
  const [descriptor] = createRegistry([LockAcquireOperation], []).operations;

  expect(
    descriptor?.cli?.parseArgs(["prod", "--reason", "deploy the API", "--ttl", "30m"]),
  ).toEqual({ ok: true, value: { name: "prod", reason: "deploy the API", ttl: "30m" } });
  expect(descriptor?.cli?.parseArgs(["prod", "--reason", "x"]).ok).toBe(false);
});
