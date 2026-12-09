import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import { defaultConfig } from "@/core/utils/config.utils.ts";
import { orchPaths, tryAbsPath } from "@/core/utils/paths.utils.ts";
import type { Gateways } from "@/gateways/gateways.typedefs.ts";
import type { Sqlite } from "@/gateways/sqlite/sqlite.typedefs.ts";
import { makeBlobsFake } from "@/testing/fakes/blobs.fake.ts";
import { makeClaudeFilesFake } from "@/testing/fakes/claudeFiles.fake.ts";
import { makeClockFake } from "@/testing/fakes/clock.fake.ts";
import { makeConfigFileFake } from "@/testing/fakes/configFile.fake.ts";
import { makeEnvFake } from "@/testing/fakes/env.fake.ts";
import { makeFsFake } from "@/testing/fakes/fs.fake.ts";
import { makeGitFake } from "@/testing/fakes/git.fake.ts";
import { makeHerdrAppFake } from "@/testing/fakes/herdrApp.fake.ts";
import { makeHerdrCoreFake } from "@/testing/fakes/herdrCore.fake.ts";
import { makeLoggerFake } from "@/testing/fakes/logger.fake.ts";
import { makePlanEventLogFake } from "@/testing/fakes/planEventLog.fake.ts";
import { makePlanReviewApiFake } from "@/testing/fakes/planReviewApi.fake.ts";
import { makeProcFake } from "@/testing/fakes/process.fake.ts";
import { makeRandomFake } from "@/testing/fakes/random.fake.ts";
import { makeRpcSocketFake } from "@/testing/fakes/rpcSocket.fake.ts";
import { makeSqliteMemory } from "@/testing/fakes/sqlite.fake.ts";
import { makeStdioFake } from "@/testing/fakes/stdio.fake.ts";
import { makeTelegramHttpFake } from "@/testing/fakes/telegramHttp.fake.ts";

const FAKE_ORCH_HOME = tryAbsPath("/home/test/.orch");
if (FAKE_ORCH_HOME === null) throw new Error("fixture home is not absolute");

export const TEST_PATHS = orchPaths(FAKE_ORCH_HOME);

/** Every fake at once, wired the way `AppGateways` wires the real adapters, so a test
 * overrides only what it cares about. `openDatabase` hands out one in-memory
 * database per path, like the real container. */
export function makeTestGateways(overrides: Partial<Gateways> = {}): Gateways {
  const databases = new Map<string, Sqlite>();
  const defaults: Gateways = {
    fs: makeFsFake(),
    blobs: makeBlobsFake(),
    clock: makeClockFake(),
    env: makeEnvFake(),
    logger: makeLoggerFake(),
    proc: makeProcFake(),
    stdio: makeStdioFake(),
    rpcSocket: makeRpcSocketFake(),
    configFile: makeConfigFileFake(TEST_PATHS.config, {
      ok: true,
      value: defaultConfig(),
    }),
    herdrCore: makeHerdrCoreFake(),
    herdrApp: makeHerdrAppFake(),
    git: makeGitFake(),
    random: makeRandomFake(),
    telegramHttp: makeTelegramHttpFake(),
    claudeFiles: makeClaudeFilesFake(),
    planEventLog: makePlanEventLogFake(),
    planReviewApi: makePlanReviewApiFake(),
    openDatabase: (path: AbsPath) => {
      const existing = databases.get(path);
      if (existing !== undefined) return existing;
      const database = makeSqliteMemory();
      databases.set(path, database);
      return database;
    },
  };
  return { ...defaults, ...overrides };
}
