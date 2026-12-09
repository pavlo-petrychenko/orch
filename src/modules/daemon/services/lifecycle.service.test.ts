import { describe, expect, test } from "bun:test";

import { tryAbsPath } from "@/core/utils/paths.utils.ts";
import { createRegistry } from "@/core/utils/registry.utils.ts";
import type { Sqlite } from "@/gateways/sqlite/sqlite.typedefs.ts";
import { MIGRATIONS } from "@/modules/daemon/constants/migrations.constants.ts";
import { HelloOperation } from "@/modules/daemon/operations/hello.operation.ts";
import { AppendService } from "@/modules/journal/index.ts";
import { makeClockFake } from "@/testing/fakes/clock.fake.ts";
import { makeFsFake } from "@/testing/fakes/fs.fake.ts";
import { makeLoggerFake } from "@/testing/fakes/logger.fake.ts";
import { FAKE_PID, makeProcFake } from "@/testing/fakes/process.fake.ts";
import { makeRpcSocketFake } from "@/testing/fakes/rpcSocket.fake.ts";
import { makeSqliteFile, makeSqliteMemory } from "@/testing/fakes/sqlite.fake.ts";
import { makeTelegramHttpFake } from "@/testing/fakes/telegramHttp.fake.ts";
import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";
import { configFrom } from "@/testing/fixtures/journal.fixture.ts";
import { TEST_PATHS } from "@/testing/fixtures/testGateways.fixture.ts";
import { createTempDir } from "@/testing/utils/tempDir.utils.ts";

import { LifecycleService } from "./lifecycle.service.ts";

function setup() {
  const fs = makeFsFake();
  const proc = makeProcFake();
  const rpcSocket = makeRpcSocketFake();
  const database = makeSqliteMemory();
  const ctx = makeAppContext(
    { fs, proc, rpcSocket, openDatabase: () => database },
    createRegistry([HelloOperation], []),
  );
  return { fs, proc, rpcSocket, database, service: new LifecycleService(ctx) };
}

describe("LifecycleService.start", () => {
  test("takes the lock, migrates, removes a stale socket and listens", async () => {
    const { fs, rpcSocket, database, service } = setup();
    await fs.writeFile(TEST_PATHS.socket, "stale");

    const started = await service.start();

    expect(started.ok).toBe(true);
    expect(fs.files.get(TEST_PATHS.lock)).toBe(`${FAKE_PID}\n`);
    expect(fs.files.has(TEST_PATHS.socket)).toBe(false);
    expect(rpcSocket.serving()).toEqual([TEST_PATHS.socket]);
    expect(database.getUserVersion()).toBe(MIGRATIONS.length);
  });

  test("records the boot in the meta table", async () => {
    const { database, service } = setup();
    await service.start();

    const rows = database.query<{ key: string; value: string }>(
      "SELECT key, value FROM meta ORDER BY key",
      [],
    );

    expect(rows.map((row) => row.key)).toEqual([
      "daemon_pid",
      "daemon_started_at",
      "daemon_version",
    ]);
    expect(rows.find((row) => row.key === "daemon_pid")?.value).toBe(String(FAKE_PID));
  });

  test("a second daemon is refused while the first holds the lock", async () => {
    const { fs, proc, service } = setup();
    await fs.writeFile(TEST_PATHS.lock, "777\n");
    proc.alivePids.add(777);

    const started = await service.start();

    expect(started.ok).toBe(false);
    expect(started.ok ? "" : started.error.code).toBe("conflict");
    expect(started.ok ? "" : started.error.message).toContain("pid 777");
  });

  test("a socket that fails to open releases the lock again", async () => {
    const { fs, rpcSocket, service } = setup();
    rpcSocket.failNextServe("boom");

    const started = await service.start();

    expect(started.ok).toBe(false);
    expect(fs.files.has(TEST_PATHS.lock)).toBe(false);
  });

  test("a socket path over the OS limit is refused before anything is touched", async () => {
    const fs = makeFsFake();
    const longHome = tryAbsPath(`/${"a".repeat(110)}`);
    if (longHome === null) throw new Error("not absolute");
    const ctx = makeAppContext({ fs }, createRegistry([], []));
    const longPaths = {
      ...ctx.paths,
      socket: tryAbsPath(`${longHome}/orch.sock`) ?? longHome,
    };

    const started = await new LifecycleService({ ...ctx, paths: longPaths }).start();

    expect(started.ok ? "" : started.error.message).toContain("shorter ORCH_HOME");
    expect(fs.files.size).toBe(0);
  });
});

describe("LifecycleService.stop", () => {
  test("stops listening, removes the socket and the lock, and closes the database", async () => {
    const { fs, rpcSocket, database, service } = setup();
    await service.start();

    await service.stop();

    expect(rpcSocket.serving()).toEqual([]);
    expect(fs.files.has(TEST_PATHS.lock)).toBe(false);
    expect(() => database.query("SELECT 1", [])).toThrow();
  });

  test("stopping a daemon that never started does nothing", async () => {
    const { service } = setup();
    await service.stop();
  });
});

function firedWakeMes(database: Sqlite): number | undefined {
  return database.query<{ n: number }>(
    "SELECT count(*) AS n FROM events WHERE type = 'WakeMeFired'",
    [],
  )[0]?.n;
}

function setupTelegram(replies: boolean) {
  const telegramHttp = makeTelegramHttpFake();
  const database = makeSqliteMemory();
  const ctx = makeAppContext(
    { telegramHttp, openDatabase: () => database },
    createRegistry([HelloOperation], []),
    configFrom({ telegram: { chat_id: 42, token_file: "/t/token", replies } }),
  );
  return { telegramHttp, service: new LifecycleService(ctx) };
}

describe("Telegram replies", () => {
  test("start begins a long poll of the bot, and stop ends it", async () => {
    const { telegramHttp, service } = setupTelegram(true);

    await service.start();
    await Bun.sleep(0);
    const waitingWhileRunning = telegramHttp.waiting();
    await service.stop();

    expect(waitingWhileRunning).toBe(1);
    expect(telegramHttp.waiting()).toBe(0);
  });

  test("with replies off the bot is never polled", async () => {
    const { telegramHttp, service } = setupTelegram(false);

    await service.start();
    await Bun.sleep(0);
    await service.stop();

    expect(telegramHttp.offsets).toEqual([]);
  });
});

describe("timers.restart", () => {
  test("a timer due while the daemon was down fires exactly once at the next boot, and never again", async () => {
    const temp = createTempDir("orch-restart");
    const file = tryAbsPath(`${temp.path}/orch.db`) ?? temp.path;
    const fs = makeFsFake();
    const clock = makeClockFake();
    const logger = makeLoggerFake();
    const boot = async () => {
      const database = makeSqliteFile(file);
      const ctx = makeAppContext({
        fs,
        clock,
        logger,
        rpcSocket: makeRpcSocketFake(),
        openDatabase: () => database,
      });
      const service = new LifecycleService(ctx);
      expect((await service.start()).ok).toBe(true);
      return { ctx, database, service };
    };

    try {
      const first = await boot();
      new AppendService(first.ctx).append(
        {
          type: "WakeMeRequested",
          orchestratorId: null,
          reason: "restart",
          dueAt: clock.nowMs() + 60_000,
        },
        "test",
      );
      await first.service.stop();
      clock.advanceMs(120_000);

      const second = await boot();
      const afterSecond = firedWakeMes(second.database);
      await second.service.stop();
      const third = await boot();
      const afterThird = firedWakeMes(third.database);
      await third.service.stop();

      expect([afterSecond, afterThird]).toEqual([1, 1]);
      expect(logger.entries.map((entry) => entry.message)).toContain(
        "timer catch-up (boot): 1 overdue timer(s) fired",
      );
    } finally {
      temp.remove();
    }
  });
});
