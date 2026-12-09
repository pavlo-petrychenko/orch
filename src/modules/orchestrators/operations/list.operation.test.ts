import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { ListOperation } from "./list.operation.ts";

test("the list operation is a CLI command and an RPC method", () => {
  const [descriptor] = createRegistry([ListOperation], []).operations;

  expect(descriptor?.name).toBe("orchestrators.list");
  expect(descriptor?.cli?.path).toEqual(["list"]);
  expect(descriptor?.surfaces.includes("rpc")).toBe(true);
});
