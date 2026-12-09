import { describe, expect, test } from "bun:test";

import type { JsonValue } from "@/core/types/json.typedefs.ts";
import { createRegistry } from "@/core/utils/registry.utils.ts";
import type { RpcClient } from "@/gateways/rpcSocket/rpcSocket.typedefs.ts";
import { HelloOperation } from "@/modules/daemon/operations/hello.operation.ts";
import { AdminRebuildOperation, AppendService } from "@/modules/journal/index.ts";
import { PingOperation } from "@/modules/meta/index.ts";
import { makeRpcSocketFake } from "@/testing/fakes/rpcSocket.fake.ts";
import { makeSqliteMemory } from "@/testing/fakes/sqlite.fake.ts";
import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";
import { migrate } from "@/testing/fixtures/journal.fixture.ts";
import { TEST_PATHS } from "@/testing/fixtures/testGateways.fixture.ts";

import { RpcServerService } from "./rpcServer.service.ts";

const HELLO = {
  protocol: 1,
  client: "cli",
  scope: "person",
  terminalId: null,
  version: "0.1.0",
} as const;

async function startServer(afterCall: () => void = () => undefined) {
  const rpcSocket = makeRpcSocketFake();
  const registry = createRegistry([HelloOperation, PingOperation], []);
  const ctx = makeAppContext({ rpcSocket }, registry);
  const started = await new RpcServerService(ctx)
    .onAfterCall(afterCall)
    .start(TEST_PATHS.socket);
  if (!started.ok) throw new Error(started.error.message);
  const connected = await rpcSocket.connect(TEST_PATHS.socket, 100);
  if (!connected.ok) throw new Error(connected.error.message);
  return { rpcSocket, client: connected.value, handle: started.value };
}

async function startOwned() {
  const rpcSocket = makeRpcSocketFake();
  const database = migrate(makeSqliteMemory());
  const registry = createRegistry([HelloOperation, AdminRebuildOperation], []);
  const ctx = makeAppContext({ rpcSocket, openDatabase: () => database }, registry);
  const appender = new AppendService(ctx);
  appender.append(
    {
      type: "OrchestratorRegistered",
      orchestratorId: "or-1",
      name: "billing",
      terminalId: "t-orch",
    },
    "test",
  );
  appender.append(
    {
      type: "AgentAdopted",
      agentId: "ag-1",
      orchestratorId: "or-1",
      name: "lane",
      terminalId: "t-agent",
      startsAs: "working",
    },
    "test",
  );
  const started = await new RpcServerService(ctx).start(TEST_PATHS.socket);
  if (!started.ok) throw new Error(started.error.message);
  const connected = await rpcSocket.connect(TEST_PATHS.socket, 100);
  if (!connected.ok) throw new Error(connected.error.message);
  return connected.value;
}

async function call(client: RpcClient, method: string, params: JsonValue) {
  const answered = await client.call(method, params, 100);
  if (!answered.ok) throw new Error(answered.error.message);
  return answered.value;
}

describe("RpcServerService", () => {
  test("listens on the socket path it is given", async () => {
    const { rpcSocket } = await startServer();
    expect(rpcSocket.serving()).toEqual([TEST_PATHS.socket]);
  });

  test("every successful call is announced to the after-call listener; a refused one is not", async () => {
    let calls = 0;
    const { client } = await startServer(() => (calls += 1));

    await call(client, "meta.ping", {});
    await call(client, "hello", HELLO);
    await call(client, "meta.ping", {});

    expect(calls).toBe(2);
  });

  test("a call before hello is refused with the reason", async () => {
    const { client } = await startServer();

    const response = await call(client, "meta.ping", {});

    expect(response).toMatchObject({ error: { code: -32002 } });
  });

  test("after hello, operations run under the declared scope", async () => {
    const { client } = await startServer();

    const hello = await call(client, "hello", HELLO);
    const ping = await call(client, "meta.ping", {});

    expect(hello).toMatchObject({ result: { protocol: 1, daemonVersion: "0.1.0" } });
    expect(ping).toMatchObject({ result: { pong: true, version: "0.1.0" } });
  });

  test("a hello on another protocol is refused and opens no session", async () => {
    const { client } = await startServer();

    const hello = await call(client, "hello", { ...HELLO, protocol: 99 });
    const ping = await call(client, "meta.ping", {});

    expect(hello).toMatchObject({ error: { code: -32003 } });
    expect(ping).toMatchObject({ error: { code: -32002 } });
  });

  test("a malformed hello is invalid params", async () => {
    const { client } = await startServer();

    const hello = await call(client, "hello", { protocol: 1 });

    expect(hello).toMatchObject({ error: { code: -32602 } });
  });

  test("an unknown method is method-not-found", async () => {
    const { client } = await startServer();
    await call(client, "hello", HELLO);

    expect(await call(client, "nope", {})).toMatchObject({ error: { code: -32601 } });
  });

  test("the session ends with the connection", async () => {
    const { rpcSocket, client } = await startServer();
    await call(client, "hello", HELLO);
    client.close();

    const reconnected = await rpcSocket.connect(TEST_PATHS.socket, 100);
    if (!reconnected.ok) throw new Error("expected to reconnect");

    expect(await call(reconnected.value, "meta.ping", {})).toMatchObject({
      error: { code: -32002 },
    });
  });

  test("a socket that cannot open is an unavailable error naming the path", async () => {
    const rpcSocket = makeRpcSocketFake();
    rpcSocket.failNextServe("address in use");
    const ctx = makeAppContext({ rpcSocket }, createRegistry([HelloOperation], []));

    const started = await new RpcServerService(ctx).start(TEST_PATHS.socket);

    expect(started.ok).toBe(false);
    expect(started.ok ? "" : started.error.code).toBe("unavailable");
    expect(started.ok ? "" : started.error.message).toContain("address in use");
  });

  describe("the scope comes from who owns the terminal, not from the hello", () => {
    test("a terminal nobody owns is the person, even when the client declares agent", async () => {
      const client = await startOwned();
      await call(client, "hello", { ...HELLO, scope: "agent", terminalId: "t-own" });

      const rebuilt = await call(client, "admin.rebuild", {});

      expect(rebuilt).toHaveProperty("result");
    });

    test("an agent's terminal is the agent, even when the client declares person", async () => {
      const client = await startOwned();
      await call(client, "hello", { ...HELLO, scope: "person", terminalId: "t-agent" });

      const rebuilt = await call(client, "admin.rebuild", {});

      expect(rebuilt).toMatchObject({
        error: { message: expect.stringContaining("agent caller") },
      });
    });

    test("an orchestrator's terminal is the orchestrator", async () => {
      const client = await startOwned();
      await call(client, "hello", { ...HELLO, scope: "person", terminalId: "t-orch" });

      const rebuilt = await call(client, "admin.rebuild", {});

      expect(rebuilt).toMatchObject({
        error: { message: expect.stringContaining("orchestrator caller") },
      });
    });
  });
});
