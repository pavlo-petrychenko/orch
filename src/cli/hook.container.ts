import { HC_TERMINAL_ID_ENV } from "@/cli/cli.constants.ts";
import { type HookGateways, HookRuntime } from "@/cli/hook.runtime.ts";
import { OrchRpcClient } from "@/cli/rpc.client.ts";
import { ORCH_HOME_ENV } from "@/core/constants/paths.constants.ts";
import { defaultConfig } from "@/core/utils/config.utils.ts";
import { orchPaths, resolveOrchHome } from "@/core/utils/paths.utils.ts";
import { ClockAdapter } from "@/gateways/clock/clock.adapter.ts";
import { ConfigFileAdapter } from "@/gateways/configFile/configFile.adapter.ts";
import type { Env } from "@/gateways/env/env.typedefs.ts";
import type { FileSystem } from "@/gateways/fs/fs.typedefs.ts";
import { LoggerAdapter } from "@/gateways/logger/logger.adapter.ts";
import { ProcAdapter } from "@/gateways/process/process.adapter.ts";
import { RpcSocketAdapter } from "@/gateways/rpcSocket/rpcSocket.adapter.ts";
import type { Stdio } from "@/gateways/stdio/stdio.typedefs.ts";

/** Builds what `orch hook` runs, and nothing more: every Claude session on the machine
 * starts one per hook, so it must not load the registry, the MCP SDK or SQLite. A bad
 * config falls back to the defaults (and is logged): a hook never fails. */
export async function buildHookRuntime(
  env: Env,
  fs: FileSystem,
  stdio: Stdio,
): Promise<HookRuntime | null> {
  const home = resolveOrchHome(env.get(ORCH_HOME_ENV), env.home());
  if (!home.ok) {
    stdio.writeStderr(`orch: ${home.error}`);
    return null;
  }
  const paths = orchPaths(home.value);
  const loaded = await new ConfigFileAdapter(fs, paths.config).load();
  const config = loaded.ok ? loaded.value : defaultConfig();
  const clock = new ClockAdapter();
  const logger = new LoggerAdapter(paths.log, config.log.level, clock);
  if (!loaded.ok) logger.error(`ignoring invalid config: ${loaded.error}`);
  const gateways: HookGateways = {
    fs,
    clock,
    env,
    logger,
    proc: new ProcAdapter(),
    stdio,
    rpcSocket: new RpcSocketAdapter(),
  };
  const terminalId = env.get(HC_TERMINAL_ID_ENV) ?? null;
  const client = new OrchRpcClient(gateways.rpcSocket, paths, {
    client: "hook",
    scope: terminalId === null ? "person" : "agent",
    terminalId,
  });
  return new HookRuntime(gateways, paths, config, client);
}
