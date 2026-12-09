import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { RenameOperation } from "./rename.operation.ts";

test("the rename operation is declared as a CLI command and an RPC method, not an MCP tool", () => {
  const [descriptor] = createRegistry([RenameOperation], []).operations;

  expect(descriptor?.name).toBe("agents.rename");
  expect(descriptor?.surfaces).toEqual(["cli", "rpc"]);
  expect(descriptor?.cli?.path).toEqual(["rename"]);
});
