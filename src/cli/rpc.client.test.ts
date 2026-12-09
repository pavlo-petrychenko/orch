import { describe, expect, test } from "bun:test";

import { JSONRPC_VERSION } from "@/core/constants/rpc.constants.ts";
import type { RpcRequest, RpcResponse } from "@/core/schemas/rpc.schema.ts";
import type { JsonValue } from "@/core/types/json.typedefs.ts";
import { makeRpcSocketFake } from "@/testing/fakes/rpcSocket.fake.ts";
import { TEST_PATHS } from "@/testing/fixtures/testGateways.fixture.ts";

import { OrchRpcClient } from "./rpc.client.ts";

const IDENTITY = { client: "cli", scope: "person", terminalId: null } as const;

function success(request: RpcRequest, result: JsonValue): RpcResponse {
  return { jsonrpc: JSONRPC_VERSION, id: request.id, result };
}

async function setup(onRequest: (request: RpcRequest) => RpcResponse) {
  const rpcSocket = makeRpcSocketFake();
  const seen: RpcRequest[] = [];
  await rpcSocket.serve(TEST_PATHS.socket, {
    onRequest: async (request) => {
      seen.push(request);
      return onRequest(request);
    },
    onClose: () => undefined,
  });
  return { rpcSocket, seen, client: new OrchRpcClient(rpcSocket, TEST_PATHS, IDENTITY) };
}

describe("OrchRpcClient.call", () => {
  test("says hello with its identity, then makes the call, and returns the result", async () => {
    const { client, seen } = await setup((request) =>
      success(request, { method: request.method }),
    );

    const result = await client.call("meta.ping", {}, 100);

    expect(result).toEqual({ ok: true, value: { method: "meta.ping" } });
    expect(seen.map((request) => request.method)).toEqual(["hello", "meta.ping"]);
    expect(seen[0]?.params).toEqual({
      protocol: 1,
      client: "cli",
      scope: "person",
      terminalId: null,
      version: "0.1.1",
    });
  });

  test("no daemon on the socket is daemon_down, with the way to start one", async () => {
    const rpcSocket = makeRpcSocketFake();
    const client = new OrchRpcClient(rpcSocket, TEST_PATHS, IDENTITY);

    const result = await client.call("meta.ping", {}, 100);

    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.error.kind).toBe("daemon_down");
    expect(result.ok ? "" : result.error.message).toContain("orch daemon run");
    expect(result.ok ? "" : result.error.message).toContain(TEST_PATHS.socket);
  });

  test("an error from the daemon keeps its code, and a failed hello wins over the call", async () => {
    const { client, seen } = await setup((request) => ({
      jsonrpc: JSONRPC_VERSION,
      id: request.id,
      error: { code: -32003, message: "protocol mismatch" },
    }));

    const result = await client.call("meta.ping", {}, 100);

    expect(result).toEqual({
      ok: false,
      error: { kind: "rpc", code: "protocol_mismatch", message: "protocol mismatch" },
    });
    // The call is pipelined behind hello; the daemon refuses it for the same reason.
    expect(seen.map((request) => request.method)).toEqual(["hello", "meta.ping"]);
  });

  test("an error on the call itself is returned with its code", async () => {
    const { client } = await setup((request) =>
      request.method === "hello"
        ? success(request, {})
        : {
            jsonrpc: JSONRPC_VERSION,
            id: request.id,
            error: { code: -32001, message: "no" },
          },
    );

    const result = await client.call("x", {}, 100);

    expect(result).toEqual({
      ok: false,
      error: { kind: "rpc", code: "forbidden", message: "no" },
    });
  });
});
