import { expect, test } from "bun:test";

import { UiInstallInputSchema, UiInstallRecordSchema } from "./uiInstall.schema.ts";

test("the input defaults to the default Herdr home and the running binary", () => {
  expect(UiInstallInputSchema.parse({})).toEqual({
    herdrHome: null,
    binary: null,
    remove: false,
  });
});

test("a record from another version is not read as this one", () => {
  const record = {
    version: 2,
    installedAt: 1,
    herdrHome: "/h",
    files: [],
    link: { path: "/h/data/orch-img", target: "/o/images" },
    keys: { path: "/h/keys.json", backup: null, written: "/o/w", added: [] },
  };

  expect(UiInstallRecordSchema.safeParse(record).success).toBe(false);
  expect(UiInstallRecordSchema.safeParse({ ...record, version: 1 }).success).toBe(true);
});
