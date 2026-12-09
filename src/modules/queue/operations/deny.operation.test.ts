import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { DenyOperation } from "./deny.operation.ts";

test("deny is a CLI command that reaches the daemon over rpc", () => {
  const [descriptor] = createRegistry([DenyOperation], []).operations;

  expect(descriptor?.name).toBe("queue.deny");
  expect(descriptor?.cli?.path).toEqual(["deny"]);
  expect(descriptor?.surfaces).toEqual(["cli", "rpc"]);
});
