import { HC_TERMINAL_ID_ENV } from "@/cli/cli.constants.ts";
import { hooks, operations } from "@/cli/registry.wiring.ts";
import { makeSharedUnits } from "@/core/base/appUnit.base.ts";
import { ORCH_HOME_ENV } from "@/core/constants/paths.constants.ts";
import type { Config } from "@/core/schemas/config.schema.ts";
import type { AppContext } from "@/core/types/context.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { defaultConfig } from "@/core/utils/config.utils.ts";
import { orchPaths, resolveOrchHome } from "@/core/utils/paths.utils.ts";
import { createRegistry } from "@/core/utils/registry.utils.ts";
import { ConfigFileAdapter } from "@/gateways/configFile/configFile.adapter.ts";
import type { Env } from "@/gateways/env/env.typedefs.ts";
import type { FileSystem } from "@/gateways/fs/fs.typedefs.ts";
import { AppGateways } from "@/gateways/gateways.container.ts";

/** `strict` refuses to start on a bad `config.toml`. `lenient` is for hooks, which must
 * never fail: they fall back to the defaults and log what was wrong. */
export type ConfigPolicy = "strict" | "lenient";

/** Builds the real `AppContext` for one process: the orch home (honouring `ORCH_HOME`),
 * the config from it, the real gateways, and the registry from the explicit wiring.
 * `reloadConfig` re-reads the file and swaps what `config` returns from then on. */
export async function buildContext(
  env: Env,
  fs: FileSystem,
  policy: ConfigPolicy,
): Promise<Result<AppContext, string>> {
  const home = resolveOrchHome(env.get(ORCH_HOME_ENV), env.home());
  if (!home.ok) return home;
  const paths = orchPaths(home.value);

  const loaded = await new ConfigFileAdapter(fs, paths.config).load();
  if (!loaded.ok && policy === "strict") return loaded;
  const config: Config = loaded.ok ? loaded.value : defaultConfig();

  const gateways = new AppGateways(paths, config);
  if (!loaded.ok) gateways.logger.error(`ignoring invalid config: ${loaded.error}`);
  const terminalId = env.get(HC_TERMINAL_ID_ENV) ?? null;
  let current = config;
  const context: AppContext = {
    gateways,
    get config() {
      return current;
    },
    paths,
    registry: createRegistry(operations, hooks),
    caller: { scope: terminalId === null ? "person" : "agent", terminalId },
    shared: makeSharedUnits(),
    reloadConfig: async () => {
      const reloaded = await gateways.configFile.load();
      if (reloaded.ok) current = reloaded.value;
      return reloaded;
    },
  };
  return { ok: true, value: context };
}
