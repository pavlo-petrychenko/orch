import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { NotifyTestOperation } from "./notifyTest.operation.ts";

test("notify test runs only from the CLI, for a person", () => {
  const [descriptor] = createRegistry([NotifyTestOperation], []).operations;

  expect(descriptor?.name).toBe("telegram.notify_test");
  expect(descriptor?.surfaces).toEqual(["cli"]);
  expect(descriptor?.scopes).toEqual(["person"]);
  expect(descriptor?.cli?.path).toEqual(["notify", "test"]);
  expect(descriptor?.mcp).toBeNull();
});
