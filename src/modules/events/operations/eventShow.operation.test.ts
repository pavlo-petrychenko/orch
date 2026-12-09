import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { EventShowOperation } from "./eventShow.operation.ts";

test("events.show is declared once and builds into a registry", () => {
  const [descriptor] = createRegistry([EventShowOperation], []).operations;

  expect(descriptor?.name).toBe("events.show");
  expect(descriptor?.surfaces).toEqual(["cli", "rpc"]);
  expect(descriptor?.mcp).toBeNull();
  expect(descriptor?.cli?.path).toEqual(["show"]);
});
