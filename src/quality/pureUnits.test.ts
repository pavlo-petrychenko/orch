import { expect, test } from "bun:test";

import { PURE_KINDS, kindOf } from "@/testing/utils/sourceKinds.utils.ts";
import {
  importsOf,
  isProductionFile,
  listSourceFiles,
  readSources,
  stripComments,
} from "@/testing/utils/sourceTree.utils.ts";

/**
 * Classes are for units that get `AppContext` or carry a decorator. Pure units
 * (reducers, utils, formatters, schemas, entities) are plain functions and values, so
 * they need no context to call and no fake to test. And zod stays at the edge: it is
 * how a boundary decodes JSON, so only schema files (and the MCP server, which turns a
 * schema into a tool description) import it as a value.
 */
const CLASS_DECLARATION = /^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s/m;

/** The unit kinds that hold behavior and so are classes. */
const CLASS_KINDS: ReadonlySet<string> = new Set([
  "services",
  "useCases",
  "repositories",
  "operations",
  "hooks",
]);

test("pure kinds hold no class", async () => {
  const pure = listSourceFiles()
    .filter(isProductionFile)
    .filter((path) => PURE_KINDS.has(kindOf(path) ?? ""));
  expect(pure.length).toBeGreaterThan(20);

  const violations = (await readSources(pure))
    .filter(({ text }) => CLASS_DECLARATION.test(stripComments(text)))
    .map(({ path }) => path);

  expect(violations).toEqual([]);
});

test("the kinds that hold behavior are classes", async () => {
  const behavior = listSourceFiles()
    .filter(isProductionFile)
    .filter((path) => CLASS_KINDS.has(kindOf(path) ?? ""));
  expect(behavior.length).toBeGreaterThan(15);

  const violations = (await readSources(behavior))
    .filter(({ text }) => !CLASS_DECLARATION.test(stripComments(text)))
    .map(({ path }) => path);

  expect(violations).toEqual([]);
});

/** A value import of zod outside a schema file. A type-only import is erased and fine. */
const ZOD_VALUE_IMPORT_ALLOWED: ReadonlySet<string> = new Set(["cli/mcp.server.ts"]);

test("zod is imported as a value only by schema files", async () => {
  const files = await readSources(listSourceFiles().filter(isProductionFile));
  const zodImports = files.flatMap(({ path, text }) =>
    importsOf(text)
      .filter((ref) => ref.specifier === "zod")
      .map((ref) => ({ path, typeOnly: ref.typeOnly })),
  );
  expect(zodImports.length).toBeGreaterThan(8);

  const violations = zodImports
    .filter(({ path, typeOnly }) => !typeOnly && !path.endsWith(".schema.ts"))
    .filter(({ path }) => !ZOD_VALUE_IMPORT_ALLOWED.has(path))
    .map(({ path }) => path);

  expect(violations).toEqual([]);
});

test("the exception for zod values has no stale entry", async () => {
  const sources = await readSources([...ZOD_VALUE_IMPORT_ALLOWED]);
  expect(sources.length).toBeGreaterThan(0);

  const stale = sources
    .filter(
      ({ text }) =>
        !importsOf(text).some((ref) => ref.specifier === "zod" && !ref.typeOnly),
    )
    .map(({ path }) => path);

  expect(stale).toEqual([]);
});
