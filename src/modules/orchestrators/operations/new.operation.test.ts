import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { NewOperation } from "./new.operation.ts";

test("the new operation is declared and builds into a registry", () => {
  const [descriptor] = createRegistry([NewOperation], []).operations;

  expect(descriptor?.name).toBe("orchestrators.new");
  expect(descriptor?.surfaces.includes("rpc")).toBe(true);
});
