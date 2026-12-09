import { describe, expect, test } from "bun:test";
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

/** The mod is plain JavaScript for Herdr, with no types; it is loaded as it ships. */
async function modData() {
  return import(join(ROOT, "mods/orch/data.js"));
}

describe("the mod's person", () => {
  test("is told apart by the id board.json gives, never by a name", async () => {
    const { isPerson } = await modData();
    const board = { person: { id: "person", name: "Ann" } };

    expect([
      isPerson(board, "person"),
      isPerson(board, "Ann"),
      isPerson(board, "agent"),
      isPerson(null, "person"),
    ]).toEqual([true, false, false, true]);
  });

  test("shows the first letter of the configured name, or 'you' with no name", async () => {
    const { personAvatar } = await modData();

    expect([
      personAvatar({ person: { id: "person", name: "ann" } }),
      personAvatar({ person: { id: "person", name: null } }),
      personAvatar({ person: { id: "person", name: "  " } }),
      personAvatar(null),
    ]).toEqual(["A", "you", "you", "you"]);
  });

  test("is tagged as 'you'; no mod file tags anyone by name", async () => {
    const { TAGGED_LABEL } = await modData();
    const named = HERDR_FILES.filter((file) => /@[a-z]+ tagged/i.test(file.text));

    expect(TAGGED_LABEL).toBe("tagged you");
    expect(HERDR_FILES.length).toBeGreaterThan(0);
    expect(named.map((file) => file.path)).toEqual([]);
  });
});

describe("the mod's time words", () => {
  const NOW = 1_700_000_000_000;
  const MIN = 60_000;

  test("say how long ago, in the largest units that fit", async () => {
    const { ago } = await modData();

    expect([
      ago(NOW - 10_000, NOW),
      ago(NOW - 5 * MIN, NOW),
      ago(NOW - 70 * MIN, NOW),
      ago(NOW - 120 * MIN, NOW),
      ago(NOW - 3 * 24 * 60 * MIN, NOW),
    ]).toEqual(["now", "5m", "1h 10m", "2h", "3d"]);
  });

  test("say what is left until a time", async () => {
    const { until } = await modData();

    expect([until(NOW + 4 * MIN, NOW), until(NOW + 10_000, NOW)]).toEqual([
      "in 4m",
      "any moment",
    ]);
  });
});
