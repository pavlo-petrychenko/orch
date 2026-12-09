import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";

import { UiToggleOperation } from "./uiToggle.operation.ts";

test("ui toggle runs in the CLI process, for the user only, and reads --herdr-home", () => {
  const [descriptor] = createRegistry([UiToggleOperation], []).operations;

  expect(descriptor?.surfaces).toEqual(["cli"]);
  expect(descriptor?.scopes).toEqual(["person"]);
  expect(descriptor?.cli?.parseArgs(["--herdr-home", "/h"])).toEqual({
    ok: true,
    value: { herdrHome: "/h" },
  });
  expect(descriptor?.cli?.parseArgs(["extra"]).ok).toBe(false);
});
