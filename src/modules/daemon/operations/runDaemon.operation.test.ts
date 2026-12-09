import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";
import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";

import { RunDaemonOperation } from "./runDaemon.operation.ts";

const registry = createRegistry([RunDaemonOperation], []);

test("daemon run is a CLI command a person runs, never an RPC method", async () => {
  const [descriptor] = registry.operations;
  expect(descriptor?.cli?.path).toEqual(["daemon", "run"]);
  expect(descriptor?.surfaces).toEqual(["cli"]);

  const ctx = makeAppContext({}, registry);
  const call = { name: "daemon.run", input: {}, surface: "rpc" } as const;

  const overRpc = await registry.invokeOperation(ctx, { ...call, caller: "person" });
  expect(overRpc.ok ? "" : overRpc.error.code).toBe("not_found");
});

test("an agent may not start a daemon even from the CLI surface", async () => {
  const result = await registry.invokeOperation(makeAppContext({}, registry), {
    name: "daemon.run",
    input: {},
    caller: "agent",
    surface: "cli",
  });

  expect(result.ok ? "" : result.error.code).toBe("forbidden");
});
