import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { KeepOperation } from "./keep.operation.ts";

test("keep is a CLI command that reaches the daemon over rpc", () => {
  const [descriptor] = createRegistry([KeepOperation], []).operations;

  expect(descriptor?.name).toBe("queue.keep");
  expect(descriptor?.cli?.path).toEqual(["keep"]);
  expect(descriptor?.surfaces).toEqual(["cli", "rpc"]);
});
