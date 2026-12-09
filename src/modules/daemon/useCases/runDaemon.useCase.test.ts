import { expect, test } from "bun:test";

import { createRegistry } from "@/core/utils/registry.utils.ts";
import { HelloOperation } from "@/modules/daemon/operations/hello.operation.ts";
import { makeFsFake } from "@/testing/fakes/fs.fake.ts";
import { FAKE_PID, makeProcFake } from "@/testing/fakes/process.fake.ts";
import { makeRpcSocketFake } from "@/testing/fakes/rpcSocket.fake.ts";
import { makeSqliteMemory } from "@/testing/fakes/sqlite.fake.ts";
import { makeStdioFake } from "@/testing/fakes/stdio.fake.ts";
import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";
import { TEST_PATHS } from "@/testing/fixtures/testGateways.fixture.ts";

import { RunDaemonUseCase } from "./runDaemon.useCase.ts";

function setup() {
  const fs = makeFsFake();
  const proc = makeProcFake();
  const rpcSocket = makeRpcSocketFake();
  const stdio = makeStdioFake();
  const database = makeSqliteMemory();
  const ctx = makeAppContext(
    { fs, proc, rpcSocket, stdio, openDatabase: () => database },
    createRegistry([HelloOperation], []),
  );
  return { fs, proc, rpcSocket, stdio, useCase: new RunDaemonUseCase(ctx) };
}

test("runs until a termination signal, announces itself, then cleans up", async () => {
  const { fs, proc, rpcSocket, stdio, useCase } = setup();

  const running = useCase.execute({});
  await Bun.sleep(0);
  expect(rpcSocket.serving()).toEqual([TEST_PATHS.socket]);
  expect(stdio.stdout).toEqual([
    `orchd 0.1.1 listening on ${TEST_PATHS.socket} (pid ${FAKE_PID})`,
  ]);

  proc.terminate("SIGTERM");
  const result = await running;

  expect(result).toEqual({
    ok: true,
    value: { pid: FAKE_PID, socketPath: TEST_PATHS.socket, stoppedBy: "SIGTERM" },
  });
  expect(rpcSocket.serving()).toEqual([]);
  expect(fs.files.has(TEST_PATHS.lock)).toBe(false);
});

test("a daemon that is already running makes the second one fail without waiting", async () => {
  const { fs, proc, stdio, useCase } = setup();
  await fs.writeFile(TEST_PATHS.lock, "777\n");
  proc.alivePids.add(777);

  const result = await useCase.execute({});

  expect(result.ok ? "" : result.error.code).toBe("conflict");
  expect(stdio.stdout).toEqual([]);
});

test("a signal that arrives while the daemon boots still ends in a clean stop", async () => {
  const { fs, proc, rpcSocket, useCase } = setup();

  const running = useCase.execute({});
  proc.terminate("SIGTERM");
  const result = await running;

  expect(result.ok ? result.value.stoppedBy : "").toBe("SIGTERM");
  expect(rpcSocket.serving()).toEqual([]);
  expect(fs.files.has(TEST_PATHS.lock)).toBe(false);
});
