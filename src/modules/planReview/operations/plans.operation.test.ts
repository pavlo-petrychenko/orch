import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { PlansOperation } from "./plans.operation.ts";

test("plans is a CLI command and an rpc call, and has no MCP tool", () => {
  const [descriptor] = createRegistry([PlansOperation], []).operations;

  expect(descriptor?.name).toBe("plans.list");
  expect(descriptor?.cli?.path).toEqual(["plans"]);
  expect(descriptor?.surfaces).toEqual(["cli", "rpc"]);
});
