import { expect, test } from "bun:test";

import {
  type ImportEdge,
  importEdgesOf,
  importsOf,
  isProductionFile,
  listSourceFiles,
  moduleOf,
  readSources,
} from "@/testing/utils/sourceTree.utils.ts";

/**
 * A module is only swappable if nothing depends on its insides. Each test asserts its
 * own input is non-empty before it asserts on it: a rule over an empty set always
 * passes, and an import regex that stops matching would otherwise go unnoticed.
 */
function collectEdges(): Promise<readonly ImportEdge[]> {
  return importEdgesOf(listSourceFiles());
}

/** A type or a frozen value has no behavior to swap and cannot be half of a runtime
 * cycle, so declarations are reachable directly. Only implementation goes through the
 * barrel. */
const DECLARATION_SUFFIXES = [".typedefs.ts", ".constants.ts"];

function isDeclaration(path: string): boolean {
  return DECLARATION_SUFFIXES.some((suffix) => path.endsWith(suffix));
}

test("an import of another feature module names its index.ts, never a file inside it", async () => {
  const edges = await collectEdges();
  const intoModules = edges.filter(({ target }) => target.startsWith("modules/"));
  expect(intoModules.length).toBeGreaterThan(5);

  const violations = intoModules
    .filter(({ importer, target }) => moduleOf(importer) !== moduleOf(target))
    .filter(
      ({ target }) => target !== `${moduleOf(target)}/index.ts` && !isDeclaration(target),
    )
    .map(({ importer, target }) => `${importer} -> @/${target}`);

  expect(violations).toEqual([]);
});

test("only tests reach into testing/", async () => {
  const edges = await collectEdges();
  const intoTesting = edges.filter(({ target }) => target.startsWith("testing/"));
  expect(intoTesting.length).toBeGreaterThan(20);

  const violations = intoTesting
    .filter(({ importer }) => isProductionFile(importer))
    .map(({ importer, target }) => `${importer} -> @/${target}`);

  expect(violations).toEqual([]);
});

test("a relative import stays in its own folder", async () => {
  const relative = (await readSources(listSourceFiles())).flatMap(({ path, text }) =>
    importsOf(text)
      .filter((ref) => ref.specifier.startsWith(".") && ref.specifier.endsWith(".ts"))
      .map((ref) => ({ path, specifier: ref.specifier })),
  );
  expect(relative.length).toBeGreaterThan(5);

  const violations = relative
    .filter(
      ({ specifier }) => !specifier.startsWith("./") || specifier.slice(2).includes("/"),
    )
    .map(({ path, specifier }) => `${path}: ${specifier}`);
  expect(violations).toEqual([]);
});

/** Groups that may form a cycle: the feature modules, `cli/`, `gateways/` and `core/`.
 * `testing/` and `quality/` are test support and never part of the product graph. */
function groupOf(path: string): string {
  return moduleOf(path);
}

const NON_PRODUCT_GROUPS: ReadonlySet<string> = new Set(["testing", "quality"]);

function findCycle(
  graph: ReadonlyMap<string, ReadonlySet<string>>,
): readonly string[] | null {
  const done = new Set<string>();
  const walk = (node: string, trail: readonly string[]): readonly string[] | null => {
    const at = trail.indexOf(node);
    if (at >= 0) return [...trail.slice(at), node];
    if (done.has(node)) return null;
    for (const next of graph.get(node) ?? []) {
      const found = walk(next, [...trail, node]);
      if (found !== null) return found;
    }
    done.add(node);
    return null;
  };
  for (const node of graph.keys()) {
    const found = walk(node, []);
    if (found !== null) return found;
  }
  return null;
}

test("no import cycle between modules, gateways, cli and core", async () => {
  const edges = (await collectEdges()).filter(({ importer }) =>
    isProductionFile(importer),
  );
  const graph = new Map<string, Set<string>>();
  for (const { importer, target } of edges) {
    const from = groupOf(importer);
    const to = groupOf(target);
    if (from === to || NON_PRODUCT_GROUPS.has(to) || isDeclaration(target)) continue;
    graph.set(from, (graph.get(from) ?? new Set<string>()).add(to));
  }
  expect(graph.size).toBeGreaterThanOrEqual(3);

  expect(findCycle(graph)).toBeNull();
});

test("the cycle finder sees a cycle", () => {
  const graph = new Map([
    ["a", new Set(["b"])],
    ["b", new Set(["c"])],
    ["c", new Set(["a"])],
  ]);
  expect(findCycle(graph)).toEqual(["a", "b", "c", "a"]);
  expect(findCycle(new Map([["a", new Set(["b"])]]))).toBeNull();
});
