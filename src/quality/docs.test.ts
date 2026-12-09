import { expect, test } from "bun:test";

import { Glob } from "bun";

import {
  SOURCE_ROOT,
  listSourceFiles,
  moduleOf,
  readSources,
} from "@/testing/utils/sourceTree.utils.ts";

/**
 * One `CLAUDE.md` per area, nowhere else: the kernel, the gateways, the cli, the quality
 * tests and each feature module. Its H1 is its own path, so a doc copied from another
 * folder fails instead of quietly describing the wrong one; and it stays at 20 lines or
 * fewer, so it is read.
 */
const MAX_LINES = 20;

/** `testing/` is test support with its own kind folders and no doc of its own. */
const UNDOCUMENTED_AREAS: ReadonlySet<string> = new Set(["testing", "migrations"]);

test("every area has a CLAUDE.md, nowhere else, H1 = its own path, at most 20 lines", async () => {
  const areas = new Set(
    listSourceFiles()
      .map(moduleOf)
      .filter((area) => !UNDOCUMENTED_AREAS.has(area)),
  );
  expect(areas.size).toBeGreaterThanOrEqual(6);

  const docs = [...new Glob("**/CLAUDE.md").scanSync(SOURCE_ROOT)].map((path) =>
    path.slice(0, -"/CLAUDE.md".length),
  );

  expect([...areas].filter((area) => !docs.includes(area)).toSorted()).toEqual([]);
  expect(docs.filter((doc) => !areas.has(doc)).toSorted()).toEqual([]);

  const texts = await readSources(docs.map((doc) => `${doc}/CLAUDE.md`));
  expect(texts.length).toBeGreaterThanOrEqual(6);
  const violations = texts.flatMap(({ path, text }) => {
    const doc = path.slice(0, -"/CLAUDE.md".length);
    const lines = text.trimEnd().split("\n");
    return [
      lines.length > MAX_LINES ? `${doc}: ${lines.length} lines` : null,
      lines[0] === `# ${doc}` ? null : `${doc}: H1 is "${lines[0]}"`,
    ].filter((entry): entry is string => entry !== null);
  });
  expect(violations).toEqual([]);
});
