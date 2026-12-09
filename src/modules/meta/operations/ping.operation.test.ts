import { expect, test } from "bun:test";

import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { createRegistry } from "@/core/utils/registry.utils.ts";
import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";

import { PingOperation } from "./ping.operation.ts";

const registry = createRegistry([PingOperation], []);

test("ping is a CLI command, an RPC method and the MCP tool orch_ping", () => {
  const [descriptor] = registry.operations;

  expect(descriptor?.name).toBe("meta.ping");
  expect(descriptor?.surfaces).toEqual(["cli", "rpc", "mcp"]);
  expect(descriptor?.cli?.path).toEqual(["ping"]);
  expect(descriptor?.mcp?.toolName).toBe("orch_ping");
});

test("every caller scope may ping, and the answer matches its output schema", async () => {
  const ctx = makeAppContext({}, registry);

  const results = await Promise.all(
    CALLER_SCOPES.map((caller) =>
      registry.invokeOperation(ctx, {
        name: "meta.ping",
        input: {},
        caller,
        surface: "rpc",
      }),
    ),
  );

  expect(results.map((result) => result.ok)).toEqual([true, true, true, true]);
});

test("ping rejects arguments", async () => {
  const result = await registry.invokeOperation(makeAppContext({}, registry), {
    name: "meta.ping",
    input: { loud: true },
    caller: "person",
    surface: "rpc",
  });

  expect(result.ok ? "" : result.error.code).toBe("invalid_input");
});
