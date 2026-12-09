import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";
import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";

import { HelloOperation } from "./hello.operation.ts";

const registry = createRegistry([HelloOperation], []);

test("hello is an RPC method every scope may call, with no CLI or MCP face", () => {
  const [descriptor] = registry.operations;

  expect(descriptor?.name).toBe("hello");
  expect(descriptor?.surfaces).toEqual(["rpc"]);
  expect(descriptor?.cli).toBeNull();
  expect(descriptor?.mcp).toBeNull();
  expect(descriptor?.scopes).toEqual(["orchestrator", "agent", "person", "daemon"]);
});

test("a matching protocol is answered over rpc, a mismatching one is refused", async () => {
  const ctx = makeAppContext({}, registry);
  const call = (protocol: number) =>
    registry.invokeOperation(ctx, {
      name: "hello",
      input: {
        protocol,
        client: "mcp",
        scope: "agent",
        terminalId: "t1",
        version: "0.1.0",
      },
      caller: "agent",
      surface: "rpc",
    });

  expect((await call(1)).ok).toBe(true);
  const refused = await call(2);
  expect(refused.ok ? "" : refused.error.code).toBe("protocol_mismatch");
});
