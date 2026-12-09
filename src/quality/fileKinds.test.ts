import { expect, test } from "bun:test";

import {
  isProductionFile,
  listSourceFiles,
  readSources,
  stripComments,
} from "@/testing/utils/sourceTree.utils.ts";

/**
 * What a file is called says what is in it. A `*.typedefs.ts` that also holds a
 * function, or a constant inline in a service, sends the reader back to opening files.
 * (Where each kind lives is `folderPerKind.test.ts`; which units are pure is
 * `pureUnits.test.ts`.)
 */
const FUNCTION_DECLARATION = /^\s*(?:export\s+)?(?:async\s+)?function\s/m;
const ARROW_FUNCTION_EXPORT =
  /^\s*export\s+const\s+\w+\s*(?::[^=]+)?=\s*(?:async\s*)?\(/m;
/** A declaration file holds literal values; deriving one from another at module scope
 * runs on every import and hides the emitted value behind a transform. */
const MODULE_SCOPE_ARRAY_METHOD = /\.(?:map|filter|reduce)\(/;

async function declarationViolations(suffix: string): Promise<readonly string[]> {
  const paths = listSourceFiles()
    .filter(isProductionFile)
    .filter((path) => path.endsWith(suffix));
  expect(paths.length).toBeGreaterThan(5);

  const sources = await readSources(paths);
  const violations = sources.flatMap(({ path, text }) => {
    const code = stripComments(text);
    return [
      FUNCTION_DECLARATION.test(code) ? `${path}: function declaration` : null,
      ARROW_FUNCTION_EXPORT.test(code) ? `${path}: exported arrow function` : null,
      MODULE_SCOPE_ARRAY_METHOD.test(code) ? `${path}: .map/.filter/.reduce` : null,
    ].filter((entry): entry is string => entry !== null);
  });
  return violations;
}

test("a *.typedefs.ts file declares only types, never behavior", async () => {
  expect(await declarationViolations(".typedefs.ts")).toEqual([]);
});

test("a *.constants.ts file declares only values, never behavior", async () => {
  expect(await declarationViolations(".constants.ts")).toEqual([]);
});

const ALLOWED_SUFFIXES = [
  ".typedefs.ts",
  ".constants.ts",
  ".entity.ts",
  ".reducer.ts",
  ".service.ts",
  ".useCase.ts",
  ".repository.ts",
  ".operation.ts",
  ".hook.ts",
  ".schema.ts",
  ".formatter.ts",
  ".utils.ts",
  ".base.ts",
  ".decorator.ts",
  ".adapter.ts",
  ".container.ts",
  ".runtime.ts",
  ".client.ts",
  ".server.ts",
  ".wiring.ts",
];

/** Entry points rather than one of the kinds. */
const ALLOWED_EXACT_NAMES: ReadonlySet<string> = new Set(["index.ts", "main.ts"]);

test("every production file carries a role suffix, so its name says what is inside", () => {
  const files = listSourceFiles().filter(isProductionFile);
  expect(files.length).toBeGreaterThan(60);

  const violations = files.filter((path) => {
    const basename = path.split("/").pop() ?? path;
    if (ALLOWED_EXACT_NAMES.has(basename)) return false;
    return !ALLOWED_SUFFIXES.some((suffix) => basename.endsWith(suffix));
  });

  expect(violations).toEqual([]);
});

test("every module root exposes an index.ts, and no folder below a module root does", () => {
  const files = listSourceFiles().filter(isProductionFile);
  const moduleRoots = new Set(
    files
      .filter((path) => path.startsWith("modules/"))
      .map((path) => path.split("/").slice(0, 2).join("/")),
  );
  expect(moduleRoots.size).toBeGreaterThanOrEqual(2);

  const missing = [...moduleRoots].filter((root) => !files.includes(`${root}/index.ts`));
  const nested = files.filter(
    (path) =>
      path.endsWith("/index.ts") && !moduleRoots.has(path.slice(0, -"/index.ts".length)),
  );

  expect(missing).toEqual([]);
  expect(nested).toEqual([]);
});
