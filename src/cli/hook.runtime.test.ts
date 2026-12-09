import { describe, expect, test } from "bun:test";

import { JSONRPC_VERSION } from "@/core/constants/rpc.constants.ts";
import type { RpcRequest, RpcResponse } from "@/core/schemas/rpc.schema.ts";
import { defaultConfig } from "@/core/utils/config.utils.ts";
import type { Gateways } from "@/gateways/gateways.typedefs.ts";
import { makeClockFake } from "@/testing/fakes/clock.fake.ts";
import { makeEnvFake } from "@/testing/fakes/env.fake.ts";
import { makeFsFake } from "@/testing/fakes/fs.fake.ts";
import { makeLoggerFake } from "@/testing/fakes/logger.fake.ts";
import { FAKE_PID, makeProcFake } from "@/testing/fakes/process.fake.ts";
import { makeRpcSocketFake } from "@/testing/fakes/rpcSocket.fake.ts";
import { makeStdioFake } from "@/testing/fakes/stdio.fake.ts";
import { makeTestGateways, TEST_PATHS } from "@/testing/fixtures/testGateways.fixture.ts";

import { HookRuntime } from "./hook.runtime.ts";
import { OrchRpcClient } from "./rpc.client.ts";

const NOW = 1_700_000_000_123;

async function setup(options: {
  stdin?: string;
  terminal?: string | null;
  daemon?: ((request: RpcRequest) => RpcResponse | Promise<RpcResponse>) | null;
  overrides?: Partial<Gateways>;
}) {
  const terminal = options.terminal === undefined ? "t7" : options.terminal;
  const fs = makeFsFake();
  const logger = makeLoggerFake();
  const stdio = makeStdioFake(options.stdin ?? '{"session_id":"s1"}');
  const rpcSocket = makeRpcSocketFake();
  const seen: RpcRequest[] = [];
  const daemon = options.daemon ?? null;
  if (daemon !== null) {
    await rpcSocket.serve(TEST_PATHS.socket, {
      onRequest: async (request) => {
        seen.push(request);
        return daemon(request);
      },
      onClose: () => undefined,
    });
  }
  const gateways = makeTestGateways({
    fs,
    logger,
    stdio,
    rpcSocket,
    proc: makeProcFake(),
    clock: makeClockFake(NOW),
    env: makeEnvFake(terminal === null ? {} : { HC_TERMINAL_ID: terminal }),
    ...options.overrides,
  });
  const client = new OrchRpcClient(gateways.rpcSocket, TEST_PATHS, {
    client: "hook",
    scope: "agent",
    terminalId: terminal,
  });
  const runtime = new HookRuntime(gateways, TEST_PATHS, defaultConfig(), client);
  return { fs, logger, stdio, seen, runtime };
}

const ACCEPT = (request: RpcRequest): RpcResponse => ({
  jsonrpc: JSONRPC_VERSION,
  id: request.id,
  result:
    request.method === "hello"
      ? { protocol: 1, daemonVersion: "0.1.0", pid: 5 }
      : { accepted: true, handled: false, result: null },
});

describe("HookRuntime forwarding", () => {
  test("forwards the envelope with the terminal id and always exits 0", async () => {
    const { runtime, seen, stdio, fs } = await setup({ terminal: "t7", daemon: ACCEPT });

    await runtime.run("Stop");

    const ingest = seen.find((request) => request.method === "hook.ingest");
    expect(ingest?.params).toEqual({
      event: "Stop",
      terminalId: "t7",
      receivedAtMs: NOW,
      payload: { session_id: "s1" },
      replayed: false,
    });
    expect(stdio.exitCodes).toEqual([0]);
    expect(fs.files.size).toBe(0);
  });

  test("a payload that is not JSON is forwarded as raw text, not lost", async () => {
    const { runtime, seen } = await setup({ stdin: "plain words", daemon: ACCEPT });

    await runtime.run("Stop");

    const ingest = seen.find((request) => request.method === "hook.ingest");
    expect(ingest?.params).toMatchObject({ payload: { raw: "plain words" } });
  });

  test("a decision the daemon returns is printed for Claude Code; none prints nothing", async () => {
    const block = { decision: "block", reason: "handle wk-1" };
    const deciding = await setup({
      daemon: (request) =>
        request.method === "hello"
          ? ACCEPT(request)
          : {
              jsonrpc: JSONRPC_VERSION,
              id: request.id,
              result: { accepted: true, handled: true, result: { claude: block } },
            },
    });
    const silent = await setup({ daemon: ACCEPT });

    await deciding.runtime.run("Stop");
    await silent.runtime.run("Stop");

    expect(deciding.stdio.stdout).toEqual([JSON.stringify(block)]);
    expect(silent.stdio.stdout).toEqual([]);
  });

  test("outside Herdr there is no terminal to own, so the daemon is not asked", async () => {
    const { runtime, seen, stdio } = await setup({ terminal: null, daemon: ACCEPT });

    await runtime.run("Stop");

    expect(seen).toEqual([]);
    expect(stdio.exitCodes).toEqual([0]);
  });
});

const SLOW_ALLOW = async (request: RpcRequest): Promise<RpcResponse> => {
  if (request.method === "hello") return ACCEPT(request);
  await Bun.sleep(400);
  return {
    jsonrpc: JSONRPC_VERSION,
    id: request.id,
    result: { accepted: true, handled: true, result: { claude: { allowed: true } } },
  };
};

describe("HookRuntime waiting for a person", () => {
  test("a permission prompt is given the whole wait, so a slow answer still reaches Claude", async () => {
    const { runtime, stdio, fs } = await setup({ daemon: SLOW_ALLOW });

    await runtime.run("PermissionRequest");

    expect(stdio.stdout).toEqual([JSON.stringify({ allowed: true })]);
    expect(fs.files.size).toBe(0);
  });

  test("any other hook that is that slow is given up on after the short timeout", async () => {
    const { runtime, stdio, fs } = await setup({ daemon: SLOW_ALLOW });

    await runtime.run("PostToolUse");

    expect(stdio.stdout).toEqual([]);
    expect(stdio.exitCodes).toEqual([0]);
    expect(fs.files.size).toBe(1);
  });
});

describe("HookRuntime fails open", () => {
  test("with the daemon down, the event is spooled and the exit code is 0", async () => {
    const { runtime, fs, stdio, logger } = await setup({ terminal: "t7", daemon: null });

    await runtime.run("PreToolUse");

    const [path] = [...fs.files.keys()];
    expect(path).toBe(`${TEST_PATHS.spool}/${NOW}-${FAKE_PID}.json`);
    expect(JSON.parse(fs.files.get(path ?? "") ?? "")).toEqual({
      event: "PreToolUse",
      terminalId: "t7",
      receivedAtMs: NOW,
      payload: { session_id: "s1" },
      replayed: false,
    });
    expect(stdio.exitCodes).toEqual([0]);
    expect(logger.entries.map((entry) => entry.level)).toEqual(["warn"]);
  });

  test("a spool file is written whole or not at all: no .tmp is left behind", async () => {
    const { runtime, fs } = await setup({ daemon: null });

    await runtime.run("Stop");

    expect([...fs.files.keys()].some((path) => path.endsWith(".tmp"))).toBe(false);
  });

  test("a daemon on another protocol gets the event spooled for later", async () => {
    const { runtime, fs, stdio } = await setup({
      daemon: (request) => ({
        jsonrpc: JSONRPC_VERSION,
        id: request.id,
        error: { code: -32003, message: "protocol mismatch" },
      }),
    });

    await runtime.run("Stop");

    expect(fs.files.size).toBe(1);
    expect(stdio.exitCodes).toEqual([0]);
  });

  test("an event the daemon read and rejected is logged, not spooled: replaying cannot help", async () => {
    const { runtime, fs, logger, stdio } = await setup({
      daemon: (request) =>
        request.method === "hello"
          ? ACCEPT(request)
          : {
              jsonrpc: JSONRPC_VERSION,
              id: request.id,
              error: { code: -32602, message: "bad envelope" },
            },
    });

    await runtime.run("Stop");

    expect(fs.files.size).toBe(0);
    expect(logger.entries.at(-1)?.message).toContain("rejected the event: bad envelope");
    expect(stdio.exitCodes).toEqual([0]);
  });

  test("an unknown event name is logged and dropped, and still exits 0", async () => {
    const { runtime, fs, logger, stdio, seen } = await setup({ daemon: ACCEPT });

    await runtime.run("NotAnEvent");

    expect(seen).toEqual([]);
    expect(fs.files.size).toBe(0);
    expect(logger.entries.at(-1)?.message).toContain("not forwarded");
    expect(stdio.exitCodes).toEqual([0]);
  });

  test("anything that throws is logged and exits 0", async () => {
    const exploding = makeStdioFake();
    const { runtime, logger } = await setup({
      overrides: {
        stdio: {
          ...exploding,
          readStdin: () => Promise.reject(new Error("stdin closed")),
        },
      },
    });

    await runtime.run("Stop");

    expect(logger.entries.at(-1)?.message).toBe("hook Stop failed: stdin closed");
    expect(exploding.exitCodes).toEqual([0]);
  });

  test("a spool folder that cannot be written is logged and still exits 0", async () => {
    const fs = makeFsFake();
    const stdio = makeStdioFake();
    const { runtime, logger } = await setup({
      overrides: {
        fs: { ...fs, mkdir: () => Promise.reject(new Error("read-only")) },
        stdio,
      },
    });

    await runtime.run("Stop");

    expect(
      logger.entries.some((entry) =>
        entry.message.includes("could not spool: read-only"),
      ),
    ).toBe(true);
    expect(stdio.exitCodes).toEqual([0]);
  });
});
