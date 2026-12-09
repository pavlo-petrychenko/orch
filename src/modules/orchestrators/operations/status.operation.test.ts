import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { StatusOperation } from "./status.operation.ts";

test("the status operation is a CLI command and an RPC method", () => {
  const [descriptor] = createRegistry([StatusOperation], []).operations;

  expect(descriptor?.name).toBe("orchestrators.status");
  expect(descriptor?.cli?.path).toEqual(["status"]);
  expect(descriptor?.surfaces.includes("rpc")).toBe(true);
});
