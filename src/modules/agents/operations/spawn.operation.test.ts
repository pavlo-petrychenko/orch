import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { SpawnOperation } from "./spawn.operation.ts";

test("the spawn operation is declared and builds into a registry", () => {
  const [descriptor] = createRegistry([SpawnOperation], []).operations;

  expect(descriptor?.name).toBe("agents.spawn");
  expect(descriptor?.surfaces.includes("rpc")).toBe(true);
});
