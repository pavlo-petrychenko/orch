import { expect, test } from "bun:test";
import { readdirSync } from "node:fs";

import {
  CORE_EXTRA_SUFFIXES,
  KIND_SUFFIXES,
  MAX_FILES_PER_KIND_FOLDER,
  allKindSuffixes,
} from "@/testing/utils/sourceKinds.utils.ts";
import { SOURCE_ROOT, isTestFile } from "@/testing/utils/sourceTree.utils.ts";

/**
 * One folder per kind of file. A module root holds only `index.ts` and `CLAUDE.md`;
 * every other file sits in a kind folder whose name is the file's suffix, and a kind
 * folder holds at most ten files. "Where do I put this" then has one answer, and a file
 * in the wrong place is a failing test.
 */
type Entry = { readonly name: string; readonly isDirectory: boolean };

function entriesOf(relative: string): readonly Entry[] {
  return readdirSync(SOURCE_ROOT + relative, { withFileTypes: true })
    .map((entry) => ({ name: entry.name, isDirectory: entry.isDirectory() }))
    .toSorted((left, right) => left.name.localeCompare(right.name));
}

function moduleNames(): readonly string[] {
  return entriesOf("modules")
    .filter((entry) => entry.isDirectory)
    .map((entry) => entry.name);
}

const MODULE_ROOT_FILES: ReadonlySet<string> = new Set(["index.ts", "CLAUDE.md"]);

/** A module's kind folders: the twelve. The kernel adds `base` and `decorators`. */
function kindTableFor(area: string): ReadonlyMap<string, readonly string[]> {
  return area === "core"
    ? new Map([...KIND_SUFFIXES, ...CORE_EXTRA_SUFFIXES])
    : KIND_SUFFIXES;
}

function kindAreas(): readonly string[] {
  return ["core", ...moduleNames().map((name) => `modules/${name}`)];
}

test("the top level of src/ holds only the known areas", () => {
  const names = entriesOf("").map((entry) => entry.name);
  expect(names).toEqual([
    "cli",
    "core",
    "gateways",
    "migrations",
    "modules",
    "quality",
    "testing",
  ]);
  expect(entriesOf("").every((entry) => entry.isDirectory)).toBe(true);
});

test("a module root holds only index.ts and CLAUDE.md, and its folders are kind folders", () => {
  const modules = moduleNames();
  expect(modules.length).toBeGreaterThanOrEqual(2);

  const violations: string[] = [];
  for (const name of modules) {
    for (const entry of entriesOf(`modules/${name}`)) {
      if (!entry.isDirectory && !MODULE_ROOT_FILES.has(entry.name)) {
        violations.push(
          `modules/${name}/${entry.name}: a module root holds only index.ts and CLAUDE.md`,
        );
      }
      if (entry.isDirectory && !KIND_SUFFIXES.has(entry.name)) {
        violations.push(`modules/${name}/${entry.name}/: not a kind folder`);
      }
    }
  }

  expect(violations).toEqual([]);
});

test("core holds only kind folders and its CLAUDE.md", () => {
  const entries = entriesOf("core");
  expect(entries.length).toBeGreaterThan(3);

  const table = kindTableFor("core");
  const violations = entries
    .filter((entry) =>
      entry.isDirectory ? !table.has(entry.name) : entry.name !== "CLAUDE.md",
    )
    .map((entry) => entry.name);

  expect(violations).toEqual([]);
});

test("a file's suffix is its folder: every file sits in the folder its suffix names", () => {
  const violations: string[] = [];
  let checked = 0;
  for (const area of kindAreas()) {
    const table = kindTableFor(area);
    for (const folder of entriesOf(area).filter((entry) => entry.isDirectory)) {
      for (const file of entriesOf(`${area}/${folder.name}`)) {
        checked += 1;
        const path = `${area}/${folder.name}/${file.name}`;
        if (file.isDirectory) {
          violations.push(`${path}/: kind folders do not nest`);
          continue;
        }
        const base = file.name.replace(/\.test\.ts$/, ".ts");
        const suffixes = table.get(folder.name) ?? [];
        if (!suffixes.some((suffix) => base.endsWith(suffix))) {
          violations.push(
            `${path}: belongs in a folder that holds ${suffixes.join(" ")}`,
          );
        }
      }
    }
  }
  expect(checked).toBeGreaterThan(80);

  expect(violations).toEqual([]);
});

test("a kind suffix never appears outside a kind folder", () => {
  const outside: string[] = [];
  let checked = 0;
  const areas = ["cli", "gateways"];
  for (const area of areas) {
    const walk = (relative: string): void => {
      for (const entry of entriesOf(relative)) {
        const path = `${relative}/${entry.name}`;
        if (entry.isDirectory) {
          walk(path);
          continue;
        }
        checked += 1;
        const base = entry.name.replace(/\.test\.ts$/, ".ts");
        const kindSuffixes = allKindSuffixes().filter(
          (suffix) => ![".typedefs.ts", ".constants.ts", ".d.ts"].includes(suffix),
        );
        if (kindSuffixes.some((suffix) => base.endsWith(suffix))) outside.push(path);
      }
    };
    walk(area);
  }
  expect(checked).toBeGreaterThan(30);

  expect(outside).toEqual([]);
});

test(`a kind folder holds at most ${MAX_FILES_PER_KIND_FOLDER} files, tests not counted`, () => {
  const sizes: { path: string; count: number }[] = [];
  for (const area of kindAreas()) {
    for (const folder of entriesOf(area).filter((entry) => entry.isDirectory)) {
      const files = entriesOf(`${area}/${folder.name}`).filter(
        (entry) => !entry.isDirectory && !isTestFile(entry.name),
      );
      sizes.push({ path: `${area}/${folder.name}`, count: files.length });
    }
  }
  expect(sizes.length).toBeGreaterThan(15);

  const tooBig = sizes
    .filter(({ count }) => count > MAX_FILES_PER_KIND_FOLDER)
    .map(({ path, count }) => `${path}: ${count} files`);

  expect(tooBig).toEqual([]);
});

test("each gateway is a folder with its port, and cli stays flat", () => {
  const gateways = entriesOf("gateways").filter((entry) => entry.isDirectory);
  expect(gateways.length).toBeGreaterThanOrEqual(10);

  const violations: string[] = [];
  for (const gateway of gateways) {
    const files = entriesOf(`gateways/${gateway.name}`);
    if (!files.some((file) => file.name === `${gateway.name}.typedefs.ts`)) {
      violations.push(`gateways/${gateway.name}: no ${gateway.name}.typedefs.ts port`);
    }
    for (const file of files.filter((entry) => entry.isDirectory)) {
      violations.push(`gateways/${gateway.name}/${file.name}/: gateways do not nest`);
    }
    const count = files.filter((file) => !isTestFile(file.name)).length;
    if (count > MAX_FILES_PER_KIND_FOLDER)
      violations.push(`gateways/${gateway.name}: ${count} files`);
  }
  const loose = entriesOf("gateways")
    .filter((entry) => !entry.isDirectory)
    .map((entry) => entry.name);
  for (const name of loose) {
    if (
      ![
        "gateways.typedefs.ts",
        "gateways.container.ts",
        "gateways.container.test.ts",
        "CLAUDE.md",
      ].includes(name)
    ) {
      violations.push(`gateways/${name}: not a gateway`);
    }
  }
  const cli = entriesOf("cli");
  expect(cli.length).toBeGreaterThan(5);
  for (const entry of cli.filter((item) => item.isDirectory))
    violations.push(`cli/${entry.name}/: cli is flat`);
  const cliCount = cli.filter(
    (entry) =>
      !entry.isDirectory && !isTestFile(entry.name) && entry.name !== "CLAUDE.md",
  ).length;
  if (cliCount > MAX_FILES_PER_KIND_FOLDER) violations.push(`cli: ${cliCount} files`);

  expect(violations).toEqual([]);
});

test("testing/ has three folders, each holding the one suffix it is named for", () => {
  const expected = new Map([
    ["fakes", ".fake.ts"],
    ["fixtures", ".fixture.ts"],
    ["utils", ".utils.ts"],
  ]);
  const folders = entriesOf("testing");
  expect(folders.map((entry) => entry.name)).toEqual([...expected.keys()].toSorted());

  const violations: string[] = [];
  for (const [folder, suffix] of expected) {
    for (const file of entriesOf(`testing/${folder}`)) {
      if (!file.name.replace(/\.test\.ts$/, ".ts").endsWith(suffix)) {
        violations.push(`testing/${folder}/${file.name}: expected ${suffix}`);
      }
    }
  }

  expect(violations).toEqual([]);
});
