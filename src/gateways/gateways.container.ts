import type { Config } from "@/core/schemas/config.schema.ts";
import type { OrchPaths } from "@/core/types/paths.typedefs.ts";
import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import { expandHome, tryAbsPath } from "@/core/utils/paths.utils.ts";
import { BlobsAdapter } from "@/gateways/blobs/blobs.adapter.ts";
import type { Blobs } from "@/gateways/blobs/blobs.typedefs.ts";
import { ClaudeFilesAdapter } from "@/gateways/claudeFiles/claudeFiles.adapter.ts";
import type { ClaudeFiles } from "@/gateways/claudeFiles/claudeFiles.typedefs.ts";
import { ClockAdapter } from "@/gateways/clock/clock.adapter.ts";
import type { Clock } from "@/gateways/clock/clock.typedefs.ts";
import { ConfigFileAdapter } from "@/gateways/configFile/configFile.adapter.ts";
import type { ConfigFile } from "@/gateways/configFile/configFile.typedefs.ts";
import { EnvAdapter } from "@/gateways/env/env.adapter.ts";
import type { Env } from "@/gateways/env/env.typedefs.ts";
import { FsAdapter } from "@/gateways/fs/fs.adapter.ts";
import type { FileSystem } from "@/gateways/fs/fs.typedefs.ts";
import { GitAdapter } from "@/gateways/git/git.adapter.ts";
import type { Git } from "@/gateways/git/git.typedefs.ts";
import { HerdrAppAdapter } from "@/gateways/herdrApp/herdrApp.adapter.ts";
import type { HerdrApp } from "@/gateways/herdrApp/herdrApp.typedefs.ts";
import {
  HerdrCoreAdapter,
  resolveHerdrSocket,
} from "@/gateways/herdrCore/herdrCore.adapter.ts";
import {
  HC_TERMINAL_SOCKET_ENV,
  XDG_STATE_HOME_ENV,
} from "@/gateways/herdrCore/herdrCore.constants.ts";
import type { HerdrCore } from "@/gateways/herdrCore/herdrCore.typedefs.ts";
import { LoggerAdapter } from "@/gateways/logger/logger.adapter.ts";
import type { Logger } from "@/gateways/logger/logger.typedefs.ts";
import { PlanEventLogAdapter } from "@/gateways/planEventLog/planEventLog.adapter.ts";
import type { PlanEventLog } from "@/gateways/planEventLog/planEventLog.typedefs.ts";
import { PlanReviewApiAdapter } from "@/gateways/planReviewApi/planReviewApi.adapter.ts";
import type { PlanReviewApi } from "@/gateways/planReviewApi/planReviewApi.typedefs.ts";
import { ProcAdapter } from "@/gateways/process/process.adapter.ts";
import type { Proc } from "@/gateways/process/process.typedefs.ts";
import { RandomAdapter } from "@/gateways/random/random.adapter.ts";
import type { Random } from "@/gateways/random/random.typedefs.ts";
import { RpcSocketAdapter } from "@/gateways/rpcSocket/rpcSocket.adapter.ts";
import type { RpcSocket } from "@/gateways/rpcSocket/rpcSocket.typedefs.ts";
import { SqliteAdapter } from "@/gateways/sqlite/sqlite.adapter.ts";
import type { Sqlite } from "@/gateways/sqlite/sqlite.typedefs.ts";
import { StdioAdapter } from "@/gateways/stdio/stdio.adapter.ts";
import type { Stdio } from "@/gateways/stdio/stdio.typedefs.ts";
import { TelegramHttpAdapter } from "@/gateways/telegramHttp/telegramHttp.adapter.ts";
import type { TelegramHttp } from "@/gateways/telegramHttp/telegramHttp.typedefs.ts";

import type { Gateways } from "./gateways.typedefs.ts";

/** Builds the real `Gateways` for one orch home. The logger's threshold, the Herdr
 * socket and the Telegram token source come from the config, so the config is loaded
 * first (through a bare `FsAdapter`) and handed in. Nothing here connects or reads a
 * token: the adapters do that on first use. */
export class AppGateways implements Gateways {
  readonly fs: FileSystem;
  readonly blobs: Blobs;
  readonly clock: Clock;
  readonly env: Env;
  readonly logger: Logger;
  readonly proc: Proc;
  readonly stdio: Stdio;
  readonly rpcSocket: RpcSocket;
  readonly configFile: ConfigFile;
  readonly herdrCore: HerdrCore;
  readonly herdrApp: HerdrApp;
  readonly git: Git;
  readonly random: Random;
  readonly telegramHttp: TelegramHttp;
  readonly claudeFiles: ClaudeFiles;
  readonly planEventLog: PlanEventLog;
  readonly planReviewApi: PlanReviewApi;
  private readonly dbHandles = new Map<string, Sqlite>();

  constructor(paths: OrchPaths, config: Config) {
    this.fs = new FsAdapter();
    this.blobs = new BlobsAdapter();
    this.clock = new ClockAdapter();
    this.env = new EnvAdapter();
    this.proc = new ProcAdapter();
    this.stdio = new StdioAdapter();
    this.rpcSocket = new RpcSocketAdapter();
    this.herdrApp = new HerdrAppAdapter(this.proc, config.herdr.app);
    this.git = new GitAdapter(this.proc);
    this.random = new RandomAdapter();
    this.configFile = new ConfigFileAdapter(this.fs, paths.config);
    this.logger = new LoggerAdapter(paths.log, config.log.level, this.clock);
    const env = this.env;
    const home = env.home();
    this.claudeFiles = new ClaudeFilesAdapter(home);
    this.planEventLog = new PlanEventLogAdapter();
    this.planReviewApi = new PlanReviewApiAdapter();
    this.herdrCore = new HerdrCoreAdapter(
      resolveHerdrSocket(
        config.herdr.socket,
        env.get(HC_TERMINAL_SOCKET_ENV),
        env.get(XDG_STATE_HOME_ENV),
        home,
      ),
    );
    const tokenFile = config.telegram.tokenFile;
    this.telegramHttp = new TelegramHttpAdapter(
      {
        env: config.telegram.tokenEnv,
        file: tokenFile === null ? null : tryAbsPath(expandHome(tokenFile, home)),
        key: config.telegram.tokenKey,
      },
      (name) => env.get(name),
    );
  }

  openDatabase(path: AbsPath): Sqlite {
    const existing = this.dbHandles.get(path);
    if (existing !== undefined) return existing;
    const database = new SqliteAdapter(path);
    this.dbHandles.set(path, database);
    return database;
  }
}
