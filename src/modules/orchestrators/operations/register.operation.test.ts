import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { RegisterOperation } from "./register.operation.ts";

test("the register operation is a CLI command and an RPC method", () => {
  const [descriptor] = createRegistry([RegisterOperation], []).operations;

  expect(descriptor?.name).toBe("orchestrators.register");
  expect(descriptor?.cli?.path).toEqual(["register"]);
  expect(descriptor?.surfaces.includes("rpc")).toBe(true);
});
