import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { ConfigGetOperation } from "./configGet.operation.ts";

test("config.get is the CLI command config get and the MCP tool orch_config_get", () => {
  const [descriptor] = createRegistry([ConfigGetOperation], []).operations;

  expect(descriptor?.name).toBe("config.get");
  expect(descriptor?.surfaces).toEqual(["cli", "rpc", "mcp"]);
  expect(descriptor?.cli?.path).toEqual(["config", "get"]);
  expect(descriptor?.mcp?.toolName).toBe("orch_config_get");
});
