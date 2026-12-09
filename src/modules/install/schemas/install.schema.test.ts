import { expect, test } from "bun:test";

import { InstallInputSchema } from "./install.schema.ts";

test("install flags default to a plain install", () => {
  expect(InstallInputSchema.parse({})).toEqual({
    settingsFile: null,
    mcpFile: null,
    binary: null,
    launchd: false,
    launchdDir: null,
    remove: false,
  });
  expect(InstallInputSchema.safeParse({ settingsFile: "" }).success).toBe(false);
});
