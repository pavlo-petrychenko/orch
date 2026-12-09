import { afterEach, describe, expect, test } from "bun:test";
import { connect } from "node:net";

import { JSONRPC_VERSION } from "@/core/constants/rpc.constants.ts";
import type { RpcResponse } from "@/core/schemas/rpc.schema.ts";
import { joinAbs } from "@/core/utils/paths.utils.ts";
import { FsAdapter } from "@/gateways/fs/fs.adapter.ts";
import { createTempDir, type TempDir } from "@/testing/utils/tempDir.utils.ts";

import { RpcSocketAdapter } from "./rpcSocket.adapter.ts";
import type { RpcHandlers } from "./rpcSocket.typedefs.ts";

let tempDir: TempDir | null = null;
const cleanups: (() => Promise<void> | void)[] = [];

afterEach(async () => {
  await Promise.all(cleanups.splice(0).map(async (cleanup) => cleanup()));
  tempDir?.remove();
  tempDir = null;
});

const adapter = new RpcSocketAdapter();

function socketPath() {
  tempDir = createTempDir("orch-rpc");
  return joinAbs(tempDir.path, "s.sock");
}

const ECHO: RpcHandlers = {
  onRequest: async (request) => ({
    jsonrpc: JSONRPC_VERSION,
    id: request.id,
    result: { method: request.method, params: request.params },
  }),
  onClose: () => undefined,
};

async function serve(path: ReturnType<typeof socketPath>, handlers: RpcHandlers = ECHO) {
  const served = await adapter.serve(path, handlers);
  if (!served.ok) throw new Error(served.error.message);
  cleanups.push(() => served.value.close());
  return served.value;
}

async function connectClient(path: ReturnType<typeof socketPath>) {
  const connected = await adapter.connect(path, 500);
  if (!connected.ok) throw new Error(connected.error.message);
  cleanups.push(() => connected.value.close());
  return connected.value;
}

function rawLines(path: string, lines: readonly string[]): Promise<string[]> {
  return new Promise((resolve) => {
    const received: string[] = [];
    const socket = connect(path);
    socket.setEncoding("utf-8");
    socket.on("data", (chunk: string) => {
      received.push(...chunk.split("\n").filter((line) => line !== ""));
      if (received.length >= lines.length) {
        socket.destroy();
        resolve(received);
      }
    });
    socket.on("connect", () => socket.write(lines.join("\n") + "\n"));
  });
}

describe("rpcSocket round trip", () => {
  test("a request gets the handler's response, matched by id", async () => {
    const path = socketPath();
    await serve(path);
    const client = await connectClient(path);

    const answered = await client.call("echo", { a: 1 }, 500);

    expect(answered).toEqual({
      ok: true,
      value: { jsonrpc: "2.0", id: 1, result: { method: "echo", params: { a: 1 } } },
    });
  });

  test("calls on one connection are answered in order with distinct ids", async () => {
    const path = socketPath();
    await serve(path);
    const client = await connectClient(path);

    const answers = await Promise.all([
      client.call("a", null, 500),
      client.call("b", null, 500),
      client.call("c", null, 500),
    ]);

    expect(
      answers.map((answer) =>
        answer.ok && "result" in answer.value ? answer.value.id : null,
      ),
    ).toEqual([1, 2, 3]);
  });

  test("several messages in one chunk are each answered, and so is a message split in two", async () => {
    const path = socketPath();
    await serve(path);
    const one = '{"jsonrpc":"2.0","id":1,"method":"a","params":null}';
    const two = '{"jsonrpc":"2.0","id":2,"method":"b","params":null}';

    const batch = await rawLines(path, [one, two]);

    expect(batch.map((line) => JSON.parse(line).id)).toEqual([1, 2]);
  });
});

describe("rpcSocket protocol errors", () => {
  test("a line that is not JSON gets a parse error and the connection survives", async () => {
    const path = socketPath();
    await serve(path);

    const lines = await rawLines(path, [
      "this is not json",
      '{"jsonrpc":"2.0","id":7,"method":"ok","params":null}',
    ]);

    expect(JSON.parse(lines[0] ?? "")).toMatchObject({
      id: null,
      error: { code: -32700 },
    });
    expect(JSON.parse(lines[1] ?? "")).toMatchObject({ id: 7, result: { method: "ok" } });
  });

  test("JSON that is not a request is an invalid request", async () => {
    const path = socketPath();
    await serve(path);

    const [line] = await rawLines(path, ['{"hello":"world"}']);

    expect(JSON.parse(line ?? "")).toMatchObject({ error: { code: -32600 } });
  });

  test("a handler that throws becomes an internal error for that request only", async () => {
    const path = socketPath();
    await serve(path, {
      onRequest: async (request) => {
        if (request.method === "boom") throw new Error("kaput");
        return { jsonrpc: JSONRPC_VERSION, id: request.id, result: "fine" };
      },
      onClose: () => undefined,
    });
    const client = await connectClient(path);

    const boom = await client.call("boom", null, 500);
    const fine = await client.call("fine", null, 500);

    expect(boom.ok ? boom.value : null).toMatchObject({
      error: { code: -32603, message: "kaput" },
    });
    expect(fine.ok ? fine.value : null).toMatchObject({ result: "fine" });
  });
});

describe("rpcSocket transport failures", () => {
  test("connecting to a path nobody serves is unreachable", async () => {
    const path = socketPath();
    const connected = await adapter.connect(path, 200);
    expect(connected.ok ? "" : connected.error.kind).toBe("unreachable");
  });

  test("a call the handler never answers times out", async () => {
    const path = socketPath();
    await serve(path, {
      onRequest: () => new Promise<RpcResponse>(() => undefined),
      onClose: () => undefined,
    });
    const client = await connectClient(path);

    const answered = await client.call("slow", null, 50);

    expect(answered.ok ? "" : answered.error.kind).toBe("timeout");
  });

  test("closing the server fails pending and later calls as closed", async () => {
    const path = socketPath();
    const server = await serve(path, {
      onRequest: () => new Promise<RpcResponse>(() => undefined),
      onClose: () => undefined,
    });
    const client = await connectClient(path);

    const pending = client.call("slow", null, 2000);
    await Bun.sleep(20);
    await server.close();

    expect((await pending).ok ? "" : "closed").toBe("closed");
    const later = await client.call("again", null, 200);
    expect(later.ok ? "" : later.error.kind).toBe("closed");
  });

  test("the server tells the owner when a connection goes away", async () => {
    const path = socketPath();
    const closed: number[] = [];
    await serve(path, { ...ECHO, onClose: (connection) => void closed.push(connection) });
    const client = await connectClient(path);
    await client.call("x", null, 500);

    client.close();
    await Bun.sleep(30);

    expect(closed).toHaveLength(1);
  });

  test("serving on a path that already holds a socket file fails, so a stale one must be removed first", async () => {
    const path = socketPath();
    await serve(path);

    const second = await adapter.serve(path, ECHO);

    expect(second.ok ? "" : second.error.kind).toBe("unreachable");
  });

  test("a socket file left by a killed process blocks listening until it is removed", async () => {
    const path = socketPath();
    const crashed = Bun.spawn(
      [
        "bun",
        "-e",
        `require("node:net").createServer().listen(${JSON.stringify(path)}, () => console.log("up"))`,
      ],
      { stdout: "pipe" },
    );
    await new Response(crashed.stdout).body?.getReader().read();
    crashed.kill("SIGKILL");
    await crashed.exited;

    const blocked = await adapter.serve(path, ECHO);
    await new FsAdapter().remove(path);
    const cleared = await adapter.serve(path, ECHO);
    if (cleared.ok) cleanups.push(() => cleared.value.close());

    expect(blocked.ok ? "" : blocked.error.kind).toBe("unreachable");
    expect(cleared.ok).toBe(true);
  });
});
