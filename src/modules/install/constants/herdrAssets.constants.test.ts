import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { HERDR_FILES } from "./herdrAssets.constants.ts";

const ROOT = join(import.meta.dir, "../../../../herdr");

test("the embedded files are exactly herdr/ on disk, byte for byte", () => {
  const onDisk = readdirSync(ROOT, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(ROOT.length + 1))
    .toSorted();

  expect(onDisk.length).toBeGreaterThan(0);
  expect(HERDR_FILES.map((file) => file.path).toSorted()).toEqual(onDisk);
  for (const file of HERDR_FILES) {
    expect(file.text).toBe(readFileSync(join(ROOT, file.path), "utf-8"));
  }
});
