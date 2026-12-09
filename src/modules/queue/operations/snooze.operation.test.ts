import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { SnoozeOperation } from "./snooze.operation.ts";

test("snooze is a CLI command that reaches the daemon over rpc", () => {
  const [descriptor] = createRegistry([SnoozeOperation], []).operations;

  expect(descriptor?.name).toBe("queue.snooze");
  expect(descriptor?.cli?.path).toEqual(["snooze"]);
  expect(descriptor?.surfaces).toEqual(["cli", "rpc"]);
});
