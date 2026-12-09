import { describe, expect, test } from "bun:test";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { z } from "zod";

import { JSONRPC_VERSION } from "@/core/constants/rpc.constants.ts";
import type { RpcRequest, RpcResponse } from "@/core/schemas/rpc.schema.ts";
import { createRegistry } from "@/core/utils/registry.utils.ts";
import { HelloOperation } from "@/modules/daemon/index.ts";
import { EventWaitOperation } from "@/modules/events/index.ts";
import { RenderDiagramOperation } from "@/modules/images/index.ts";
import { HelpOperation, PingOperation } from "@/modules/meta/index.ts";
import { makeRpcSocketFake } from "@/testing/fakes/rpcSocket.fake.ts";
import { TEST_PATHS } from "@/testing/fixtures/testGateways.fixture.ts";

import { buildMcpServer } from "./mcp.server.ts";
import { hooks, operations } from "./registry.wiring.ts";
import { OrchRpcClient } from "./rpc.client.ts";

async function connect(
  daemon: ((request: RpcRequest) => RpcResponse) | null,
  tools: Parameters<typeof createRegistry>[0] = [
    HelloOperation,
    PingOperation,
    HelpOperation,
  ],
  delayMs = 0,
) {
  const rpcSocket = makeRpcSocketFake();
  const forwarded: RpcRequest[] = [];
  if (daemon !== null) {
    await rpcSocket.serve(TEST_PATHS.socket, {
      onRequest: async (request) => {
        forwarded.push(request);
        if (delayMs > 0 && request.method !== "hello") await Bun.sleep(delayMs);
        return daemon(request);
      },
      onClose: () => undefined,
    });
  }
  const server = buildMcpServer({
    operations: createRegistry(tools, []).operations,
    client: new OrchRpcClient(rpcSocket, TEST_PATHS, {
      client: "mcp",
      scope: "agent",
      terminalId: "t1",
    }),
    callTimeoutMs: 200,
    longCallTimeoutMs: 3000,
  });
  const client = new Client({ name: "test", version: "0" });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return { client, forwarded };
}

const PONG = (request: RpcRequest): RpcResponse => ({
  jsonrpc: JSONRPC_VERSION,
  id: request.id,
  result: request.method === "hello" ? { protocol: 1 } : { pong: true, pid: 9 },
});

describe("buildMcpServer tools/list", () => {
  test("lists exactly the MCP-surface operations, with a JSON schema for the input", async () => {
    const { client } = await connect(null);

    const listed = await client.listTools();

    expect(listed.tools.map((tool) => tool.name)).toEqual(["orch_ping"]);
    expect(listed.tools[0]?.description).toContain("daemon");
    expect(listed.tools[0]?.inputSchema.type).toBe("object");
  });
});

describe("buildMcpServer tools/call", () => {
  test("forwards the call to the daemon and returns its answer as text", async () => {
    const { client, forwarded } = await connect(PONG);

    const result = await client.callTool({ name: "orch_ping", arguments: {} });

    expect(result.isError).toBeFalsy();
    expect(result.content).toEqual([{ type: "text", text: '{"pong":true,"pid":9}' }]);
    expect(forwarded.map((request) => request.method)).toEqual(["hello", "meta.ping"]);
    expect(forwarded[0]?.params).toMatchObject({
      client: "mcp",
      scope: "agent",
      terminalId: "t1",
    });
  });

  test("a daemon that is down is a tool error that says so, not a crash", async () => {
    const { client } = await connect(null);

    const result = await client.callTool({ name: "orch_ping", arguments: {} });

    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain("orch daemon is not answering");
  });

  test("an unknown tool and bad arguments are tool errors", async () => {
    const { client } = await connect(PONG);

    const unknown = await client.callTool({ name: "orch_nope", arguments: {} });
    const badArguments = await client.callTool({
      name: "orch_ping",
      arguments: { extra: 1 },
    });

    expect(unknown.isError).toBe(true);
    expect(JSON.stringify(unknown.content)).toContain("unknown tool: orch_nope");
    expect(badArguments.isError).toBe(true);
  });
});

describe("buildMcpServer special results", () => {
  const PICTURE = { mimeType: "image/png", data: "AAEC" };

  test("a picture in the output reaches the agent as an image, the rest as text", async () => {
    const { client } = await connect(
      (request) => ({
        jsonrpc: JSONRPC_VERSION,
        id: request.id,
        result:
          request.method === "hello" ? { protocol: 1 } : { id: "a.png", image: PICTURE },
      }),
      [HelloOperation, RenderDiagramOperation],
    );

    const result = await client.callTool({
      name: "orch_render_diagram",
      arguments: { kind: "dot", source: "digraph{}" },
    });

    expect(result.content).toEqual([
      { type: "image", data: "AAEC", mimeType: "image/png" },
      { type: "text", text: '{"id":"a.png"}' },
    ]);
  });

  test("an output with no picture, or a null one, stays plain text", async () => {
    const { client } = await connect(
      (request) => ({
        jsonrpc: JSONRPC_VERSION,
        id: request.id,
        result:
          request.method === "hello" ? { protocol: 1 } : { id: "a.png", image: null },
      }),
      [HelloOperation, RenderDiagramOperation],
    );

    const result = await client.callTool({
      name: "orch_render_diagram",
      arguments: { kind: "dot", source: "digraph{}" },
    });

    expect(result.content).toEqual([
      { type: "text", text: '{"id":"a.png","image":null}' },
    ]);
  });

  test("a tool that waits on a person gets the long timeout, an ordinary one does not", async () => {
    const waiting = await connect(PONG, [HelloOperation, EventWaitOperation], 400);
    const ordinary = await connect(PONG, [HelloOperation, PingOperation], 400);

    const waited = await waiting.client.callTool({
      name: "orch_event_wait",
      arguments: { id: "ev_1" },
    });
    const pinged = await ordinary.client.callTool({ name: "orch_ping", arguments: {} });

    expect(waited.isError).toBeFalsy();
    expect(pinged.isError).toBe(true);
  });
});

async function listedTools() {
  const rpcSocket = makeRpcSocketFake();
  const server = buildMcpServer({
    operations: createRegistry(operations, hooks).operations,
    client: new OrchRpcClient(rpcSocket, TEST_PATHS, {
      client: "mcp",
      scope: "agent",
      terminalId: "t1",
    }),
    callTimeoutMs: 200,
    longCallTimeoutMs: 3000,
  });
  const client = new Client({ name: "test", version: "0" });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return (await client.listTools()).tools;
}

const PublishedValueSchema = z.object({ anyOf: z.array(z.object({ type: z.string() })) });

describe("buildMcpServer published schemas", () => {
  test("no tool's inputSchema holds a $ref or $defs: a client has nothing to resolve", async () => {
    const tools = await listedTools();

    expect(tools.length).toBeGreaterThan(5);
    for (const tool of tools) {
      const published = JSON.stringify(tool.inputSchema);
      expect(published).not.toContain("$ref");
      expect(published).not.toContain("$defs");
    }
  });

  test("orch_config_set takes any JSON value, a number included", async () => {
    const tool = (await listedTools()).find(
      (candidate) => candidate.name === "orch_config_set",
    );

    const value = PublishedValueSchema.parse(tool?.inputSchema.properties?.["value"]);

    expect(value.anyOf.map((branch) => branch.type)).toEqual([
      "string",
      "number",
      "boolean",
      "null",
      "array",
      "object",
    ]);
    expect(tool?.inputSchema.required).toEqual(["path", "value"]);
  });
});
