import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { CloseOperation } from "./close.operation.ts";

test("the close operation is declared and builds into a registry", () => {
  const [descriptor] = createRegistry([CloseOperation], []).operations;

  expect(descriptor?.name).toBe("agents.close");
  expect(descriptor?.surfaces.includes("rpc")).toBe(true);
});
