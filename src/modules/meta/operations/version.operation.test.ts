import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";
import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";

import { VersionOperation } from "./version.operation.ts";

const registry = createRegistry([VersionOperation], []);

test("version is CLI-only: it reports this binary, so it never goes to the daemon", async () => {
  const [descriptor] = registry.operations;
  expect(descriptor?.surfaces).toEqual(["cli"]);

  const rpc = await registry.invokeOperation(makeAppContext({}, registry), {
    name: "meta.version",
    input: {},
    caller: "person",
    surface: "rpc",
  });
  expect(rpc.ok ? "" : rpc.error.code).toBe("not_found");
});

test("running it from the CLI prints the version", async () => {
  const [descriptor] = registry.operations;
  const result = await registry.invokeOperation(makeAppContext({}, registry), {
    name: "meta.version",
    input: {},
    caller: "person",
    surface: "cli",
  });

  expect(result.ok).toBe(true);
  if (!result.ok || descriptor?.cli == null) return;
  expect(descriptor.cli.render(result.value)).toEqual({
    ok: true,
    value: ["orch 0.1.0 (protocol 1)"],
  });
});
