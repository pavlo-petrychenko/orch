/** The kind folders of a module (and of `core/`): each holds one kind of file, and the
 * kind is also the file's suffix. This table is what the quality tests check the tree
 * against; there are no other folder names. */
export const KIND_SUFFIXES: ReadonlyMap<string, readonly string[]> = new Map([
  ["types", [".typedefs.ts", ".d.ts"]],
  ["constants", [".constants.ts"]],
  ["entities", [".entity.ts"]],
  ["reducers", [".reducer.ts"]],
  ["services", [".service.ts"]],
  ["useCases", [".useCase.ts"]],
  ["repositories", [".repository.ts"]],
  ["operations", [".operation.ts"]],
  ["hooks", [".hook.ts"]],
  ["schemas", [".schema.ts"]],
  ["formatters", [".formatter.ts"]],
  ["utils", [".utils.ts"]],
]);

/** The kernel's own two extra kinds: the base classes and the decorators. A module
 * has neither. */
export const CORE_EXTRA_SUFFIXES: ReadonlyMap<string, readonly string[]> = new Map([
  ["base", [".base.ts"]],
  ["decorators", [".decorator.ts"]],
]);

export const MAX_FILES_PER_KIND_FOLDER = 10;

/** Kinds that hold pure code: plain functions and values, no gateway, no base class. */
export const PURE_KINDS: ReadonlySet<string> = new Set([
  "constants",
  "entities",
  "formatters",
  "reducers",
  "schemas",
  "utils",
]);

/** The kind folder a path sits in: `modules/<name>/<kind>/...` or `core/<kind>/...`.
 * Null for a gateway, a cli file, a module root file or anything else. */
export function kindOf(path: string): string | null {
  const segments = path.split("/");
  if (segments[0] === "modules")
    return segments.length > 3 ? (segments[2] ?? null) : null;
  if (segments[0] === "core") return segments.length > 2 ? (segments[1] ?? null) : null;
  return null;
}

/** Every suffix some kind folder owns, for finding a kind file in the wrong place. */
export function allKindSuffixes(): readonly string[] {
  return [...KIND_SUFFIXES.values(), ...CORE_EXTRA_SUFFIXES.values()].flat();
}
