import { describe, expect, test } from "bun:test";

import {
  importEdgesOf,
  importsOf,
  isProductionFile,
  listSourceFiles,
  moduleOf,
  readSources,
  srcPathOf,
  stripComments,
} from "./sourceTree.utils.ts";

describe("importsOf", () => {
  test("reads both quote kinds and a multi-line import", () => {
    const text = [
      'import { a } from "@/core/a.ts";',
      "import { b } from '@/core/b.ts';",
      "import {",
      "  c,",
      "  d,",
      '} from "@/core/c.ts";',
    ].join("\n");

    expect(importsOf(text).map((ref) => ref.specifier)).toEqual([
      "@/core/a.ts",
      "@/core/b.ts",
      "@/core/c.ts",
    ]);
  });

  test("tells type-only imports from value imports, including multi-line ones", () => {
    const text = [
      'import type { A } from "@/gateways/a.typedefs.ts";',
      "import type {",
      "  B,",
      '} from "@/gateways/b.typedefs.ts";',
      'import { type C } from "@/gateways/c.adapter.ts";',
    ].join("\n");

    expect(importsOf(text).map((ref) => ref.typeOnly)).toEqual([true, true, false]);
  });

  test("finds re-exports, side-effect imports and dynamic imports", () => {
    const text = [
      'export { a } from "./a.ts";',
      'export type { B } from "./b.ts";',
      'import "./polyfill.ts";',
      'const lazy = await import("node:fs");',
    ].join("\n");

    expect(importsOf(text)).toEqual([
      { specifier: "./a.ts", typeOnly: false },
      { specifier: "./b.ts", typeOnly: true },
      { specifier: "./polyfill.ts", typeOnly: false },
      { specifier: "node:fs", typeOnly: false },
    ]);
  });

  test("ignores an import that only appears in a comment", () => {
    const text = ['// import { x } from "node:fs";', '/* import("bun:sqlite") */'].join(
      "\n",
    );
    expect(importsOf(text)).toEqual([]);
  });
});

describe("stripComments", () => {
  test("blanks line and block comments but keeps URLs in strings and the line count", () => {
    const text = 'const url = "https://x.test"; // trailing\n/* a\nb */ const y = 1;';
    const stripped = stripComments(text);

    expect(stripped).toContain('"https://x.test"');
    expect(stripped).not.toContain("trailing");
    expect(stripped).toContain("const y = 1;");
    expect(stripped.split("\n")).toHaveLength(3);
  });
});

describe("path helpers", () => {
  test("moduleOf names the feature module or the top-level folder", () => {
    expect(moduleOf("modules/daemon/services/lock.service.ts")).toBe("modules/daemon");
    expect(moduleOf("core/utils/x.utils.ts")).toBe("core");
    expect(moduleOf("registry.wiring.ts")).toBe("registry.wiring.ts");
  });

  test("srcPathOf strips the alias and refuses everything else", () => {
    expect(srcPathOf("@/core/x.ts")).toBe("core/x.ts");
    expect(srcPathOf("./x.ts")).toBeNull();
    expect(srcPathOf("zod")).toBeNull();
  });

  test("production excludes tests, fakes and quality tests", () => {
    expect(isProductionFile("core/x.utils.ts")).toBe(true);
    expect(isProductionFile("core/x.utils.test.ts")).toBe(false);
    expect(isProductionFile("testing/fakes/a.fake.ts")).toBe(false);
    expect(isProductionFile("quality/a.test.ts")).toBe(false);
  });

  test("the source listing is sorted, non-empty and has no ambient declarations", () => {
    const files = listSourceFiles();
    expect(files.length).toBeGreaterThan(50);
    expect(files).toEqual(files.toSorted());
    expect(files.some((path) => path.endsWith(".d.ts"))).toBe(false);
  });
});

describe("reading many files", () => {
  test("readSources returns each file's text beside its path", async () => {
    const sources = await readSources(["testing/utils/sourceKinds.utils.ts"]);
    expect(sources).toHaveLength(1);
    expect(sources[0]?.text).toContain("KIND_SUFFIXES");
  });

  test("importEdgesOf lists alias imports as importer -> target and skips packages", async () => {
    const edges = await importEdgesOf(["cli/registry.wiring.ts"]);

    expect(edges.map((edge) => edge.target)).toContain("modules/daemon/index.ts");
    expect(edges.every((edge) => edge.importer === "cli/registry.wiring.ts")).toBe(true);
  });
});
