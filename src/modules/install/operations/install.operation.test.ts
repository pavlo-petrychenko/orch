import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { InstallOperation } from "./install.operation.ts";

test("install is a local CLI command for a person only", () => {
  const [descriptor] = createRegistry([InstallOperation], []).operations;

  expect(descriptor?.surfaces).toEqual(["cli"]);
  expect(descriptor?.scopes).toEqual(["person"]);
  expect(descriptor?.cli?.path).toEqual(["install"]);
});
