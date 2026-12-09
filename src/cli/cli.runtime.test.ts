import { describe, expect, spyOn, test } from "bun:test";

import { JSONRPC_VERSION } from "@/core/constants/rpc.constants.ts";
import { operationBindingOf } from "@/core/decorators/operation.decorator.ts";
import type { RpcRequest, RpcResponse } from "@/core/schemas/rpc.schema.ts";
import type { AppContext } from "@/core/types/context.typedefs.ts";
import { createRegistry } from "@/core/utils/registry.utils.ts";
import { HelloOperation, RunDaemonOperation } from "@/modules/daemon/index.ts";
import { EventResolveOperation, EventWaitOperation } from "@/modules/events/index.ts";
import { HelpOperation, PingOperation, VersionOperation } from "@/modules/meta/index.ts";
import { makeRpcSocketFake } from "@/testing/fakes/rpcSocket.fake.ts";
import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";
import { TEST_PATHS } from "@/testing/fixtures/testGateways.fixture.ts";

import { runCli } from "./cli.runtime.ts";
import { hooks, operations } from "./registry.wiring.ts";
import { OrchRpcClient } from "./rpc.client.ts";

const REGISTRY = createRegistry(
  [HelloOperation, RunDaemonOperation, PingOperation, VersionOperation, HelpOperation],
  [],
);

const PING_ANSWER = {
  pong: true,
  version: "0.1.0",
  protocol: 1,
  pid: 5,
  uptimeMs: 3000,
  startedAtMs: 1,
};

async function setup(
  daemon: ((request: RpcRequest) => RpcResponse) | null,
  registry = REGISTRY,
) {
  const rpcSocket = makeRpcSocketFake();
  if (daemon !== null) {
    await rpcSocket.serve(TEST_PATHS.socket, {
      onRequest: async (request) => daemon(request),
      onClose: () => undefined,
    });
  }
  const ctx: AppContext = makeAppContext({ rpcSocket }, registry);
  const client = new OrchRpcClient(rpcSocket, TEST_PATHS, {
    client: "cli",
    scope: "person",
    terminalId: null,
  });
  return { ctx, client };
}

const PING_DAEMON = (request: RpcRequest): RpcResponse => ({
  jsonrpc: JSONRPC_VERSION,
  id: request.id,
  result:
    request.method === "hello"
      ? { protocol: 1, daemonVersion: "0.1.0", pid: 5 }
      : PING_ANSWER,
});

describe("runCli local commands", () => {
  test("no arguments and --help both print the help, built from the registry", async () => {
    const { ctx, client } = await setup(null);

    const results = await Promise.all(
      [[], ["--help"], ["-h"], ["help"]].map((argv) => runCli(argv, ctx, client)),
    );

    expect(results.map((result) => result.exitCode)).toEqual([0, 0, 0, 0]);
    for (const result of results) {
      expect(result.lines.join("\n")).toContain("daemon run");
      expect(result.lines.join("\n")).toContain("orch_ping");
    }
  });

  test("version and -V print the version without a daemon", async () => {
    const { ctx, client } = await setup(null);

    expect((await runCli(["version"], ctx, client)).lines).toEqual([
      "orch 0.1.0 (protocol 1)",
    ]);
    expect((await runCli(["-V"], ctx, client)).lines).toEqual([
      "orch 0.1.0 (protocol 1)",
    ]);
  });
});

describe("runCli commands that go to the daemon", () => {
  test("ping prints the daemon's version and uptime", async () => {
    const { ctx, client } = await setup(PING_DAEMON);

    const result = await runCli(["ping"], ctx, client);

    expect(result).toEqual({
      lines: ["orchd 0.1.0 up 3s (pid 5, protocol 1)"],
      exitCode: 0,
      stderrMessage: null,
    });
  });

  test("with no daemon, ping fails cleanly: exit 1, a message, no output", async () => {
    const { ctx, client } = await setup(null);

    const result = await runCli(["ping"], ctx, client);

    expect(result.exitCode).toBe(1);
    expect(result.lines).toEqual([]);
    expect(result.stderrMessage).toContain("orch daemon is not answering");
    expect(result.stderrMessage).toContain("orch daemon run");
  });

  test("a daemon answer that breaks the output schema is reported, not printed", async () => {
    const { ctx, client } = await setup((request) => ({
      jsonrpc: JSONRPC_VERSION,
      id: request.id,
      result: request.method === "hello" ? {} : { pong: "yes" },
    }));

    const result = await runCli(["ping"], ctx, client);

    expect(result.exitCode).toBe(1);
    expect(result.stderrMessage).toContain("orch:");
  });
});

describe("runCli usage errors", () => {
  test("an unknown command is exit 2 and points at help", async () => {
    const { ctx, client } = await setup(null);

    const result = await runCli(["frobnicate"], ctx, client);

    expect(result.exitCode).toBe(2);
    expect(result.stderrMessage).toContain("unknown command: frobnicate");
    expect(result.stderrMessage).toContain("orch help");
  });

  test("an unexpected argument or flag is exit 2 and names the command's usage", async () => {
    const { ctx, client } = await setup(PING_DAEMON);

    const flag = await runCli(["ping", "--loud"], ctx, client);
    const operand = await runCli(["ping", "loud"], ctx, client);

    expect(flag.exitCode).toBe(2);
    expect(flag.stderrMessage).toBe("orch ping: unknown flag: --loud");
    expect(operand.exitCode).toBe(2);
    expect(operand.stderrMessage).toBe("orch ping: unexpected argument: loud");
  });

  test("the longest matching path wins: `daemon` alone is not `daemon run`", async () => {
    const { ctx, client } = await setup(null);

    const result = await runCli(["daemon"], ctx, client);

    expect(result.exitCode).toBe(2);
  });
});

describe("runCli on every registered command", () => {
  const registry = createRegistry(operations, hooks);
  const commands = registry.operations.flatMap((operation) =>
    operation.cli === null ? [] : [{ operation, cli: operation.cli }],
  );

  /** Watches every use case and the daemon client: whatever a command line may do, it
   * does through one of them. */
  async function watched() {
    const rpcSocket = makeRpcSocketFake();
    const ctx: AppContext = makeAppContext({ rpcSocket }, registry);
    const client = new OrchRpcClient(rpcSocket, TEST_PATHS, {
      client: "cli",
      scope: "person",
      terminalId: null,
    });
    const spies = [
      spyOn(client, "call"),
      ...operations.flatMap((operationClass) => {
        const binding = operationBindingOf(operationClass);
        return binding === null ? [] : [spyOn(binding.Handler.prototype, "execute")];
      }),
    ];
    return { ctx, client, spies };
  }

  test("the registry has commands to loop over", () => {
    expect(commands.length).toBeGreaterThan(10);
  });

  test("--help and -h answer with the usage line and the description, exit 0, and run nothing", async () => {
    const { ctx, client, spies } = await watched();
    const asked = commands.flatMap(({ operation, cli }) =>
      ["--help", "-h"].flatMap((help) =>
        [[], ["x"]].map((operands) => ({
          argv: [...cli.path, ...operands, help],
          expected: {
            lines: [`usage: orch ${cli.usage}`, "", operation.summary],
            exitCode: 0,
            stderrMessage: null,
          },
        })),
      ),
    );

    const results = await Promise.all(asked.map(({ argv }) => runCli(argv, ctx, client)));

    expect(results).toEqual(asked.map(({ expected }) => expected));
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    for (const spy of spies) spy.mockRestore();
  });

  test("a flag the command does not declare is exit 2 and runs nothing", async () => {
    const { ctx, client, spies } = await watched();

    const results = await Promise.all(
      commands.map(({ cli }) => runCli([...cli.path, "--no-such-flag"], ctx, client)),
    );

    for (const result of results) {
      expect(result.exitCode).toBe(2);
      expect(result.lines).toEqual([]);
      expect(result.stderrMessage).toContain("unknown flag: --no-such-flag");
    }
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    for (const spy of spies) spy.mockRestore();
  });

  test("a flag the command declares is not mistaken for an unknown one", async () => {
    const { ctx, client, spies } = await watched();

    const result = await runCli(
      ["adopt", "t1", "--orchestrator", "billing"],
      ctx,
      client,
    );

    expect(result.stderrMessage ?? "").not.toContain("unknown flag");
    for (const spy of spies) spy.mockRestore();
  });

  test("every declared flag appears in the usage line and the other way round", () => {
    for (const { cli } of commands) {
      const inUsage = [...cli.usage.matchAll(/--[a-z][a-z-]*/g)].map((match) => match[0]);
      expect(cli.flags.map((flag) => flag.name).toSorted()).toEqual(inUsage.toSorted());
    }
  });
});

describe("runCli command aliases and blocking commands", () => {
  const REGISTRY_WITH_EVENTS = createRegistry(
    [EventResolveOperation, EventWaitOperation],
    [],
  );

  test("an alias runs the operation its command runs, and a bare command still does", async () => {
    const { ctx, client } = await setup(null, REGISTRY_WITH_EVENTS);
    const call = spyOn(client, "call").mockResolvedValue({
      ok: true,
      value: { id: "ev-3", state: "resolved", by: "agent", reason: "done" },
    });

    const alias = await runCli(["event-resolve", "ev-3", "done"], ctx, client);
    const bare = await runCli(["resolve", "ev-3", "done"], ctx, client);

    expect(call.mock.calls.map(([name, input]) => [name, input])).toEqual([
      ["events.resolve", { id: "ev-3", reason: "done" }],
      ["events.resolve", { id: "ev-3", reason: "done" }],
    ]);
    expect(alias).toEqual(bare);
  });

  test("a blocking command waits longer than an ordinary one: the longest wait plus a margin", async () => {
    const { ctx, client } = await setup(null, REGISTRY_WITH_EVENTS);
    const call = spyOn(client, "call").mockResolvedValue({
      ok: true,
      value: {
        id: "ev-3",
        status: "timeout",
        state: "open",
        answer: null,
        asks: [],
        message: "m",
      },
    });

    await runCli(["event-wait", "ev-3"], ctx, client);
    await runCli(["resolve", "ev-3"], ctx, client);

    expect(call.mock.calls.map(([, , timeout]) => timeout)).toEqual([
      (ctx.config.events.waitMaxS + 30) * 1000,
      ctx.config.rpc.callTimeoutMs,
    ]);
  });
});
