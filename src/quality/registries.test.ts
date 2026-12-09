import { expect, test } from "bun:test";

import { hooks, operations } from "@/cli/registry.wiring.ts";
import { createRegistry } from "@/core/utils/registry.utils.ts";
import {
  listSourceFiles,
  readSource,
  readSources,
  stripComments,
} from "@/testing/utils/sourceTree.utils.ts";

/**
 * One `@Operation` declaration is the CLI command, the RPC method and the MCP tool, and
 * registration is an explicit list. These tests make the list and the files agree: an
 * operation that is not in `registry.wiring.ts` does not exist, so a file that exists
 * but is not listed is a bug the test names.
 */
const WIRING = "cli/registry.wiring.ts";

type Unit = { readonly path: string; readonly className: string };

function pascal(text: string): string {
  return text.slice(0, 1).toUpperCase() + text.slice(1);
}

async function unitsOf(
  suffix: string,
  decorator: string,
  classSuffix: string,
): Promise<readonly Unit[]> {
  const paths = listSourceFiles().filter((path) => path.endsWith(suffix));
  const sources = await readSources(paths);
  const units = sources.map(({ path, text }) => {
    const code = stripComments(text);
    expect(code, `${path} lacks @${decorator}(`).toContain(`@${decorator}(`);
    const classes = [...code.matchAll(/^export class (\w+)/gm)].map(
      (match) => match[1] ?? "",
    );
    const base = (path.split("/").pop() ?? "").slice(0, -suffix.length);
    expect(classes, `${path} exports exactly one class`).toEqual([
      `${pascal(base)}${classSuffix}`,
    ]);
    return { path, className: classes[0] ?? "" };
  });
  return units;
}

function listedIn(wiring: string, name: string): readonly string[] {
  const body =
    new RegExp(`export const ${name} = \\[([\\s\\S]*?)\\]`).exec(wiring)?.[1] ?? "";
  return body
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item !== "");
}

test("every operation file declares @Operation on one class named after the file", async () => {
  const units = await unitsOf(".operation.ts", "Operation", "Operation");
  expect(units.length).toBeGreaterThanOrEqual(6);
});

test("every hook file declares @Hook on one class named after the file", async () => {
  const units = await unitsOf(".hook.ts", "Hook", "Hook");
  expect(units.length).toBeGreaterThanOrEqual(1);
});

test("every operation and hook class is in registry.wiring.ts, and nothing else is", async () => {
  const wiring = stripComments(await readSource(WIRING));
  const operationUnits = await unitsOf(".operation.ts", "Operation", "Operation");
  const hookUnits = await unitsOf(".hook.ts", "Hook", "Hook");

  expect(listedIn(wiring, "operations").toSorted()).toEqual(
    operationUnits.map((unit) => unit.className).toSorted(),
  );
  expect(listedIn(wiring, "hooks").toSorted()).toEqual(
    hookUnits.map((unit) => unit.className).toSorted(),
  );
});

test("every operation and hook has a test beside it", () => {
  const files = new Set(listSourceFiles());
  const units = [...files].filter(
    (path) => path.endsWith(".operation.ts") || path.endsWith(".hook.ts"),
  );
  expect(units.length).toBeGreaterThanOrEqual(7);

  expect(units.filter((path) => !files.has(path.replace(/\.ts$/u, ".test.ts")))).toEqual(
    [],
  );
});

test("each class is exported by its module's index.ts, which is how cli reaches it", async () => {
  const units = [
    ...(await unitsOf(".operation.ts", "Operation", "Operation")),
    ...(await unitsOf(".hook.ts", "Hook", "Hook")),
  ];
  expect(units.length).toBeGreaterThanOrEqual(7);

  const indexes = await readSources(
    units.map(({ path }) => `${path.split("/").slice(0, 2).join("/")}/index.ts`),
  );
  const missing = units
    .filter(
      ({ className }, position) =>
        !new RegExp(`\\b${className}\\b`).test(
          stripComments(indexes[position]?.text ?? ""),
        ),
    )
    .map(({ path, className }) => `${path}: ${className}`);

  expect(missing).toEqual([]);
});

test("the wired registry builds: unique names, cli paths and hook events", () => {
  const registry = createRegistry(operations, hooks);

  expect(registry.operations.length).toBeGreaterThanOrEqual(6);
  const names = registry.operations.map((operation) => operation.name);
  expect(new Set(names).size).toBe(names.length);
});

// The lifecycle tools carry the noun they act on (`agent_spawn`, `orchestrator_new`);
// every other tool is `orch_<something>`.
test("every MCP tool is named orch_, agent_ or orchestrator_<something> and no tool name repeats", () => {
  const registry = createRegistry(operations, hooks);
  const tools = registry.operations.flatMap((operation) =>
    operation.mcp === null ? [] : [operation.mcp.toolName],
  );
  expect(tools.length).toBeGreaterThanOrEqual(1);

  expect(
    tools.filter((name) => !/^(orch|agent|orchestrator)_[a-z][a-z0-9_]*$/.test(name)),
  ).toEqual([]);
  expect(new Set(tools).size).toBe(tools.length);
});

test("every operation says who may call it and every surface has its binding", () => {
  const registry = createRegistry(operations, hooks);

  for (const operation of registry.operations) {
    expect(operation.scopes.length, operation.name).toBeGreaterThan(0);
    expect(operation.surfaces.includes("cli"), operation.name).toBe(
      operation.cli !== null,
    );
    expect(operation.surfaces.includes("mcp"), operation.name).toBe(
      operation.mcp !== null,
    );
  }
});
