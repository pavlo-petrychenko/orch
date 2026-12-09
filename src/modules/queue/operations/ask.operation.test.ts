import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { AskOperation } from "./ask.operation.ts";

test("ask is a CLI command that reaches the daemon over rpc", () => {
  const [descriptor] = createRegistry([AskOperation], []).operations;

  expect(descriptor?.name).toBe("queue.ask");
  expect(descriptor?.cli?.path).toEqual(["ask"]);
  expect(descriptor?.surfaces).toEqual(["cli", "rpc"]);
});
