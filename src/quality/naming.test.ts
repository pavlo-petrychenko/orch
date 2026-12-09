import { expect, test } from "bun:test";

import {
  isProductionFile,
  listSourceFiles,
  moduleOf,
} from "@/testing/utils/sourceTree.utils.ts";

/**
 * A basename prefix belongs to exactly one unit: the same prefix in two modules means
 * one concept wearing two names, which is how a rename on one side breaks the other.
 * The unit of a gateway is its own folder; the declaration kinds (types, constants,
 * schemas, utils) are shared vocabulary and are left out.
 */
const ROLE_SUFFIXES = [
  ".entity.ts",
  ".reducer.ts",
  ".service.ts",
  ".useCase.ts",
  ".repository.ts",
  ".operation.ts",
  ".hook.ts",
  ".formatter.ts",
  ".runtime.ts",
  ".client.ts",
  ".server.ts",
  ".container.ts",
];

function unitOf(path: string): string {
  const segments = path.split("/");
  return segments[0] === "gateways" && segments[1] !== undefined && segments.length > 2
    ? `gateways/${segments[1]}`
    : moduleOf(path);
}

function prefixOf(path: string): string | null {
  const basename = path.split("/").pop() ?? "";
  const suffix = ROLE_SUFFIXES.find((candidate) => basename.endsWith(candidate));
  return suffix === undefined ? null : basename.slice(0, -suffix.length);
}

test("a basename prefix belongs to exactly one module", () => {
  const prefixToUnits = new Map<string, Set<string>>();
  for (const path of listSourceFiles().filter(isProductionFile)) {
    const prefix = prefixOf(path);
    if (prefix === null) continue;
    prefixToUnits.set(
      prefix,
      (prefixToUnits.get(prefix) ?? new Set<string>()).add(unitOf(path)),
    );
  }
  expect(prefixToUnits.size).toBeGreaterThan(15);

  const collisions = [...prefixToUnits.entries()]
    .filter(([, units]) => units.size > 1)
    .map(([prefix, units]) => `${prefix} -> ${[...units].toSorted().join(", ")}`)
    .toSorted();

  expect(collisions).toEqual([]);
});
