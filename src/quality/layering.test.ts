import { expect, test } from "bun:test";

import { PURE_KINDS, kindOf } from "@/testing/utils/sourceKinds.utils.ts";
import {
  importEdgesOf,
  isProductionFile,
  listSourceFiles,
  moduleOf,
} from "@/testing/utils/sourceTree.utils.ts";

/**
 * Layer direction. Imports flow one way: cli -> modules -> core, and every layer may
 * name a gateway only through its port (`*.typedefs.ts`). Only `cli/` builds adapters.
 */
type Edge = { readonly importer: string; readonly target: string };

function productionEdges(): Promise<readonly Edge[]> {
  return importEdgesOf(listSourceFiles().filter(isProductionFile));
}

function describeEdges(edges: readonly Edge[]): readonly string[] {
  return edges.map(({ importer, target }) => `${importer} -> @/${target}`).toSorted();
}

const isGatewayPort = (target: string) =>
  target.startsWith("gateways/") && target.endsWith(".typedefs.ts");

test("core is a kernel: it imports no module, no cli and no gateway beyond its ports", async () => {
  const edges = (await productionEdges()).filter(({ importer }) =>
    importer.startsWith("core/"),
  );
  expect(edges.length).toBeGreaterThan(20);

  const violations = edges.filter(
    ({ target }) =>
      target.startsWith("modules/") ||
      target.startsWith("cli/") ||
      (target.startsWith("gateways/") && !isGatewayPort(target)),
  );

  expect(describeEdges(violations)).toEqual([]);
});

test("a gateway imports only core and the ports of other gateways (its container builds them all)", async () => {
  const edges = (await productionEdges()).filter(({ importer }) =>
    importer.startsWith("gateways/"),
  );
  expect(edges.length).toBeGreaterThan(10);

  const violations = edges.filter(({ importer, target }) => {
    if (importer === "gateways/gateways.container.ts") return false;
    if (target.startsWith("core/")) return false;
    if (moduleOf(target) === "gateways") {
      const sameGateway = importer.split("/")[1] === target.split("/")[1];
      return !sameGateway && !isGatewayPort(target);
    }
    return true;
  });

  expect(describeEdges(violations)).toEqual([]);
});

test("a module imports core, gateway ports and other modules, never cli or an adapter", async () => {
  const edges = (await productionEdges()).filter(({ importer }) =>
    importer.startsWith("modules/"),
  );
  expect(edges.length).toBeGreaterThan(30);

  const violations = edges.filter(
    ({ target }) =>
      target.startsWith("cli/") ||
      (target.startsWith("gateways/") && !isGatewayPort(target)),
  );

  expect(describeEdges(violations)).toEqual([]);
});

test("only cli/ and gateways/ import an adapter or the gateway container", async () => {
  const edges = await productionEdges();
  const intoAdapters = edges.filter(
    ({ target }) =>
      target.endsWith(".adapter.ts") || target.endsWith("gateways.container.ts"),
  );
  expect(intoAdapters.length).toBeGreaterThan(5);

  const violations = intoAdapters.filter(
    ({ importer }) => !importer.startsWith("cli/") && !importer.startsWith("gateways/"),
  );

  expect(describeEdges(violations)).toEqual([]);
});

test("reducers and the other pure kinds import no gateway and no base class", async () => {
  const edges = (await productionEdges()).filter(({ importer }) => {
    const kind = kindOf(importer);
    return kind !== null && PURE_KINDS.has(kind);
  });
  expect(edges.length).toBeGreaterThan(15);

  const violations = edges.filter(
    ({ target }) => target.startsWith("gateways/") || target.startsWith("core/base/"),
  );

  expect(describeEdges(violations)).toEqual([]);
});

const APPLICATION_KINDS: ReadonlySet<string> = new Set([
  "useCases",
  "operations",
  "hooks",
]);

test("data and service code never reach upward into use cases, operations or hooks", async () => {
  const edges = (await productionEdges()).filter(({ importer }) => {
    const kind = kindOf(importer);
    return kind === "repositories" || kind === "services";
  });
  expect(edges.length).toBeGreaterThan(5);

  const violations = edges.filter(({ target }) =>
    APPLICATION_KINDS.has(kindOf(target) ?? ""),
  );

  expect(describeEdges(violations)).toEqual([]);
});

test("a use case never imports an operation or a hook", async () => {
  const edges = (await productionEdges()).filter(
    ({ importer }) => kindOf(importer) === "useCases",
  );
  expect(edges.length).toBeGreaterThan(5);

  const violations = edges.filter(({ target }) =>
    ["operations", "hooks"].includes(kindOf(target) ?? ""),
  );

  expect(describeEdges(violations)).toEqual([]);
});
