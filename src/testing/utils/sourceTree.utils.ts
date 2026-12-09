import { Glob } from "bun";

/** What the quality tests see of the repository: the `src/` tree as relative paths and
 * texts, with the import statements pulled out by one shared parser. */
export const SOURCE_ROOT = new URL("../../", import.meta.url).pathname;

export type ImportRef = {
  readonly specifier: string;
  readonly typeOnly: boolean;
};

const STATIC_IMPORT =
  /\b(?:import|export)\s+(type\s+)?[^;'"`]*?\bfrom\s*["']([^"']+)["']/g;
const SIDE_EFFECT_IMPORT = /^\s*import\s*["']([^"']+)["']/gm;
const DYNAMIC_IMPORT = /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g;
const BLOCK_COMMENT = /\/\*[\s\S]*?\*\//g;
const LINE_COMMENT = /(^|[^:"'`\\])\/\/.*$/gm;

/** Source code with comments blanked, so a rule never trips on prose that mentions
 * `process.exit` or an import. Line structure is kept. */
export function stripComments(text: string): string {
  return text
    .replaceAll(BLOCK_COMMENT, (block) => block.replaceAll(/[^\n]/g, " "))
    .replaceAll(LINE_COMMENT, "$1");
}

/** Every module specifier a file loads: static `import`/`export ... from` (both quote
 * kinds, any line layout), bare `import "x"` and dynamic `import("x")`. */
export function importsOf(text: string): readonly ImportRef[] {
  const code = stripComments(text);
  const refs: ImportRef[] = [];
  for (const match of code.matchAll(STATIC_IMPORT)) {
    refs.push({ specifier: match[2] ?? "", typeOnly: match[1] !== undefined });
  }
  for (const match of code.matchAll(SIDE_EFFECT_IMPORT)) {
    refs.push({ specifier: match[1] ?? "", typeOnly: false });
  }
  for (const match of code.matchAll(DYNAMIC_IMPORT)) {
    refs.push({ specifier: match[1] ?? "", typeOnly: false });
  }
  return refs;
}

/** All TypeScript sources under `src/`, relative, sorted. Ambient `.d.ts` files are
 * declarations, not units, and are left out. */
export function listSourceFiles(): readonly string[] {
  return [...new Glob("**/*.ts").scanSync(SOURCE_ROOT)]
    .filter((path) => !path.endsWith(".d.ts"))
    .toSorted();
}

export function isTestFile(path: string): boolean {
  return path.endsWith(".test.ts");
}

/** Production code: not a test, not a fake or fixture, not a quality test. */
export function isProductionFile(path: string): boolean {
  if (isTestFile(path)) return false;
  return !path.startsWith("testing/") && !path.startsWith("quality/");
}

export function readSource(path: string): Promise<string> {
  return Bun.file(SOURCE_ROOT + path).text();
}

/** `modules/<name>` for feature modules, otherwise the top-level folder. */
export function moduleOf(path: string): string {
  const segments = path.split("/");
  if (segments[0] === "modules" && segments[1] !== undefined) {
    return `${segments[0]}/${segments[1]}`;
  }
  return segments[0] ?? path;
}

/** A specifier `@/x/y.ts` as the `x/y.ts` path under `src/`; null for a package or a
 * relative specifier. */
export function srcPathOf(specifier: string): string | null {
  return specifier.startsWith("@/") ? specifier.slice(2) : null;
}

export type SourceFile = {
  readonly path: string;
  readonly text: string;
};

/** Reads many files at once, so a rule can then loop over them without awaiting. */
export function readSources(paths: readonly string[]): Promise<readonly SourceFile[]> {
  return Promise.all(paths.map(async (path) => ({ path, text: await readSource(path) })));
}

export type ImportEdge = {
  readonly importer: string;
  readonly target: string;
  readonly typeOnly: boolean;
};

/** Every `@/` import in the given files, as importer -> target under `src/`. */
export async function importEdgesOf(
  paths: readonly string[],
): Promise<readonly ImportEdge[]> {
  const sources = await readSources(paths);
  return sources.flatMap(({ path, text }) =>
    importsOf(text).flatMap((ref) => {
      const target = srcPathOf(ref.specifier);
      return target === null ? [] : [{ importer: path, target, typeOnly: ref.typeOnly }];
    }),
  );
}
