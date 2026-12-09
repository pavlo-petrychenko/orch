import { expect, test } from "bun:test";

import { ClaudeSettingsSchema, InstallRecordSchema } from "./claudeSettings.schema.ts";

test("settings keep unknown keys; a hook group without hooks reads as empty", () => {
  const settings = ClaudeSettingsSchema.parse({
    model: "x",
    hooks: { Stop: [{ matcher: "" }] },
  });
  expect(settings["model"]).toBe("x");
  expect(settings.hooks?.["Stop"]?.[0]?.hooks).toEqual([]);
  expect(ClaudeSettingsSchema.safeParse([]).success).toBe(false);
  expect(
    InstallRecordSchema.safeParse({ version: 1, installedAt: 0, files: [] }).success,
  ).toBe(true);
});
