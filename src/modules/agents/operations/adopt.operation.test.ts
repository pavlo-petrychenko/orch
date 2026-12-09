import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { AdoptOperation } from "./adopt.operation.ts";

test("the adopt operation is declared and builds into a registry", () => {
  const [descriptor] = createRegistry([AdoptOperation], []).operations;

  expect(descriptor?.name.startsWith("agents.")).toBe(true);
  expect(descriptor?.surfaces.includes("rpc")).toBe(true);
});
