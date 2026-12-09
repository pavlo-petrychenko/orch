import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { Blobs } from "@/gateways/blobs/blobs.typedefs.ts";
import type { ClaudeFiles } from "@/gateways/claudeFiles/claudeFiles.typedefs.ts";
import type { Clock } from "@/gateways/clock/clock.typedefs.ts";
import type { ConfigFile } from "@/gateways/configFile/configFile.typedefs.ts";
import type { Env } from "@/gateways/env/env.typedefs.ts";
import type { FileSystem } from "@/gateways/fs/fs.typedefs.ts";
import type { Git } from "@/gateways/git/git.typedefs.ts";
import type { HerdrApp } from "@/gateways/herdrApp/herdrApp.typedefs.ts";
import type { HerdrCore } from "@/gateways/herdrCore/herdrCore.typedefs.ts";
import type { Logger } from "@/gateways/logger/logger.typedefs.ts";
import type { PlanEventLog } from "@/gateways/planEventLog/planEventLog.typedefs.ts";
import type { PlanReviewApi } from "@/gateways/planReviewApi/planReviewApi.typedefs.ts";
import type { Proc } from "@/gateways/process/process.typedefs.ts";
import type { Random } from "@/gateways/random/random.typedefs.ts";
import type { RpcSocket } from "@/gateways/rpcSocket/rpcSocket.typedefs.ts";
import type { Sqlite } from "@/gateways/sqlite/sqlite.typedefs.ts";
import type { Stdio } from "@/gateways/stdio/stdio.typedefs.ts";
import type { TelegramHttp } from "@/gateways/telegramHttp/telegramHttp.typedefs.ts";

/** Every port with a real adapter, bundled. `openDatabase` is a factory that memoizes
 * one handle per path. */
export type Gateways = {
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
  readonly openDatabase: (path: AbsPath) => Sqlite;
};
