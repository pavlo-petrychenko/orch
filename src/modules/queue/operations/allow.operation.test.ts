import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { AllowOperation } from "./allow.operation.ts";

test("allow is a CLI command that reaches the daemon over rpc", () => {
  const [descriptor] = createRegistry([AllowOperation], []).operations;

  expect(descriptor?.name).toBe("queue.allow");
  expect(descriptor?.cli?.path).toEqual(["allow"]);
  expect(descriptor?.surfaces).toEqual(["cli", "rpc"]);
});
