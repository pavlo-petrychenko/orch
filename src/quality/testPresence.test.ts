import { expect, test } from "bun:test";

import {
  isProductionFile,
  isTestFile,
  listSourceFiles,
} from "@/testing/utils/sourceTree.utils.ts";

/**
 * Every implementation file has a test beside it. A coverage percentage cannot say
 * this: Bun only instruments files some test imports, so an untested file is invisible
 * to the threshold instead of counting as zero. A structural check notices the absence
 * itself.
 */
const IMPLEMENTATION_SUFFIXES = [
  ".service.ts",
  ".useCase.ts",
  ".repository.ts",
  ".operation.ts",
  ".hook.ts",
  ".reducer.ts",
  ".formatter.ts",
  ".utils.ts",
  ".decorator.ts",
  ".adapter.ts",
  ".container.ts",
  ".runtime.ts",
  ".client.ts",
  ".server.ts",
  ".schema.ts",
];

/**
 * Each entry is a deliberate decision, not a backlog: it stays listed so the rule stays
 * true and every exception shows in review. An entry that gains a test, or whose file is
 * gone, fails the second test below.
 */
const COVERED_ELSEWHERE: ReadonlyMap<string, string> = new Map([
  [
    "gateways/stdio/stdio.adapter.ts",
    "reads the real stdin and ends the process; src/cli/main.test.ts runs it end to end",
  ],
  [
    "core/schemas/config.schema.ts",
    "every key and default is asserted through core/utils/config.utils.test.ts",
  ],
  [
    "gateways/rpcSocket/rpcClient.adapter.ts",
    "the client half of the socket; gateways/rpcSocket/rpcSocket.adapter.test.ts drives both halves",
  ],
  [
    "gateways/rpcSocket/rpcServer.adapter.ts",
    "the server half of the socket; gateways/rpcSocket/rpcSocket.adapter.test.ts drives both halves",
  ],
]);

test("every implementation file has a test beside it", () => {
  const files = listSourceFiles();
  const tests = new Set(files.filter(isTestFile));

  const implementation = files
    .filter(isProductionFile)
    .filter((path) => IMPLEMENTATION_SUFFIXES.some((suffix) => path.endsWith(suffix)));
  expect(implementation.length).toBeGreaterThan(40);

  const missing = implementation
    .filter((path) => !tests.has(path.replace(/\.ts$/u, ".test.ts")))
    .filter((path) => !COVERED_ELSEWHERE.has(path));

  expect(missing).toEqual([]);
});

test("the exception list has no stale entries", () => {
  const files = new Set(listSourceFiles());

  const stale = [...COVERED_ELSEWHERE.keys()].filter(
    (path) => !files.has(path) || files.has(path.replace(/\.ts$/u, ".test.ts")),
  );

  expect(stale).toEqual([]);
});

test("a test file always has the file it tests", () => {
  const files = new Set(listSourceFiles());
  const tests = [...files]
    .filter(isTestFile)
    .filter((path) => !path.startsWith("quality/"));
  expect(tests.length).toBeGreaterThan(40);

  const orphans = tests
    .filter((path) => !files.has(path.replace(/\.test\.ts$/u, ".ts")))
    // Tests that span a whole entry point rather than one file.
    .filter((path) => path !== "cli/main.test.ts");

  expect(orphans).toEqual([]);
});
