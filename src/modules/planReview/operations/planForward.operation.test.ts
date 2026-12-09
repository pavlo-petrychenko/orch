import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { PlanForwardOperation } from "./planForward.operation.ts";

test("plans forward is a CLI command under plans and an rpc call", () => {
  const [descriptor] = createRegistry([PlanForwardOperation], []).operations;

  expect(descriptor?.name).toBe("plans.forward");
  expect(descriptor?.cli?.path).toEqual(["plans", "forward"]);
  expect(descriptor?.surfaces).toEqual(["cli", "rpc"]);
});
