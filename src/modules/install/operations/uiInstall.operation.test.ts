import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { UiInstallOperation } from "./uiInstall.operation.ts";

test("ui install is a local CLI command for a person only", () => {
  const [descriptor] = createRegistry([UiInstallOperation], []).operations;

  expect(descriptor?.surfaces).toEqual(["cli"]);
  expect(descriptor?.scopes).toEqual(["person"]);
  expect(descriptor?.cli?.path).toEqual(["ui", "install"]);
});
