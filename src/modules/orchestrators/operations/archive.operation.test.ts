import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { ArchiveOperation } from "./archive.operation.ts";

test("the archive operation is declared and builds into a registry", () => {
  const [descriptor] = createRegistry([ArchiveOperation], []).operations;

  expect(descriptor?.name).toBe("orchestrators.archive");
  expect(descriptor?.surfaces.includes("rpc")).toBe(true);
});
