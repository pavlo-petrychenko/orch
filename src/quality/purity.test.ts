import { expect, test } from "bun:test";

import {
  importsOf,
  isProductionFile,
  listSourceFiles,
  readSources,
  stripComments,
} from "@/testing/utils/sourceTree.utils.ts";

/**
 * The kernel and the modules never touch the outside world. Only `gateways/` (the
 * adapters) and `cli/` (the composition root and its runtimes) may import a `node:` or
 * `bun:` builtin, call `fetch`, use `Bun.` or read `process.`. Everything else gets its
 * I/O through a port on `AppContext`, which is why it can be tested with a fake.
 */
const OUTSIDE_WORLD_ROOTS = ["gateways/", "cli/"];

const GLOBAL_ACCESS = [
  { name: "Bun.", pattern: /\bBun\.[A-Za-z]/ },
  { name: "process.", pattern: /\bprocess\.[a-z]/ },
  { name: "fetch(", pattern: /(?<![.\w])fetch\s*\(/ },
  { name: "console.", pattern: /\bconsole\.[a-z]/ },
];

function mustBePure(path: string): boolean {
  return !OUTSIDE_WORLD_ROOTS.some((root) => path.startsWith(root));
}

test("only gateways/ and cli/ import node: or bun: builtins", async () => {
  const pure = listSourceFiles().filter(isProductionFile).filter(mustBePure);
  expect(pure.length).toBeGreaterThan(40);

  const violations = (await readSources(pure)).flatMap(({ path, text }) =>
    importsOf(text)
      .filter((ref) => !ref.typeOnly && /^(node|bun):/.test(ref.specifier))
      .map((ref) => `${path}: ${ref.specifier}`),
  );

  expect(violations).toEqual([]);
});

test("only gateways/ and cli/ touch Bun, process, fetch or console", async () => {
  const pure = listSourceFiles().filter(isProductionFile).filter(mustBePure);
  expect(pure.length).toBeGreaterThan(40);

  const violations = (await readSources(pure)).flatMap(({ path, text }) =>
    GLOBAL_ACCESS.filter(({ pattern }) => pattern.test(stripComments(text))).map(
      ({ name }) => `${path}: ${name}`,
    ),
  );

  expect(violations).toEqual([]);
});

test("the rule has teeth: it sees a builtin in a file that should not have one", () => {
  const sample = 'import { readFileSync } from "node:fs";\nconst a = process.env;';
  expect(importsOf(sample).some((ref) => ref.specifier === "node:fs")).toBe(true);
  expect(GLOBAL_ACCESS.some(({ pattern }) => pattern.test(stripComments(sample)))).toBe(
    true,
  );
});
