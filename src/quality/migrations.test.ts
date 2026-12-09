import { expect, test } from "bun:test";

import { Glob } from "bun";

import { MIGRATIONS } from "@/modules/daemon/constants/migrations.constants.ts";
import { SOURCE_ROOT } from "@/testing/utils/sourceTree.utils.ts";

/**
 * Migrations are append-only. A migration that has run on someone's machine is history:
 * editing it changes nothing there and makes a fresh machine differ from every old one.
 * `checksums.json` pins each file's hash, so an edit, a deletion or a rename fails here
 * and the fix is a NEW numbered file. When you add one, add its hash to the pin file and
 * its entry to `MIGRATIONS`.
 */
const MIGRATIONS_DIR = `${SOURCE_ROOT}migrations/`;
const PIN_FILE = `${MIGRATIONS_DIR}checksums.json`;
const MIGRATION_NAME = /^(\d{4})_[a-z][a-zA-Z0-9]*\.sql$/;

function sqlFiles(): readonly string[] {
  return [...new Glob("*.sql").scanSync(MIGRATIONS_DIR)].toSorted();
}

async function sha256(file: string): Promise<string> {
  const bytes = await Bun.file(`${MIGRATIONS_DIR}${file}`).arrayBuffer();
  return new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
}

async function pins(): Promise<ReadonlyMap<string, string>> {
  const parsed: Record<string, string> = JSON.parse(await Bun.file(PIN_FILE).text());
  return new Map(Object.entries(parsed));
}

test("migration files are numbered 0001, 0002, ... with no gap and no duplicate", () => {
  const files = sqlFiles();
  expect(files.length).toBeGreaterThan(0);

  expect(files.filter((file) => !MIGRATION_NAME.test(file))).toEqual([]);
  expect(files.map((file) => Number(file.slice(0, 4)))).toEqual(
    files.map((_file, index) => index + 1),
  );
});

test("every migration's hash is pinned, and nothing is pinned that does not exist", async () => {
  const files = sqlFiles();
  expect(files.length).toBeGreaterThan(0);
  const pinned = await pins();

  expect([...pinned.keys()].toSorted()).toEqual([...files]);
  const hashes = await Promise.all(files.map((file) => sha256(file)));
  files.forEach((file, index) => {
    expect(
      hashes[index],
      `${file} changed after it was pinned: add a new migration`,
    ).toBe(pinned.get(file) ?? "");
  });
});

test("the MIGRATIONS list matches the files, in order", () => {
  const files = sqlFiles();
  expect(files.length).toBeGreaterThan(0);

  expect(MIGRATIONS.map((migration) => `${migration.name}.sql`)).toEqual([...files]);
  expect(MIGRATIONS.map((migration) => migration.version)).toEqual(
    files.map((_file, index) => index + 1),
  );
});

test("a migration's embedded SQL is the file's text", async () => {
  expect(MIGRATIONS.length).toBeGreaterThan(0);
  const texts = await Promise.all(
    MIGRATIONS.map((migration) =>
      Bun.file(`${MIGRATIONS_DIR}${migration.name}.sql`).text(),
    ),
  );

  expect(MIGRATIONS.map((migration) => migration.sql)).toEqual([...texts]);
});
