import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { ConfigSetOperation } from "./configSet.operation.ts";

test("config.set is the CLI command config set and the MCP tool orch_config_set", () => {
  const [descriptor] = createRegistry([ConfigSetOperation], []).operations;

  expect(descriptor?.name).toBe("config.set");
  expect(descriptor?.surfaces).toEqual(["cli", "rpc", "mcp"]);
  expect(descriptor?.cli?.path).toEqual(["config", "set"]);
  expect(descriptor?.mcp?.toolName).toBe("orch_config_set");
});
