import { makeSharedUnits } from "@/core/base/appUnit.base.ts";
import type { Config } from "@/core/schemas/config.schema.ts";
import type { AppContext, CallerIdentity } from "@/core/types/context.typedefs.ts";
import type { Registry } from "@/core/types/registry.typedefs.ts";
import { defaultConfig } from "@/core/utils/config.utils.ts";
import { createRegistry } from "@/core/utils/registry.utils.ts";
import type { Gateways } from "@/gateways/gateways.typedefs.ts";
import { makeTestGateways, TEST_PATHS } from "@/testing/fixtures/testGateways.fixture.ts";

export const TEST_CALLER: CallerIdentity = { scope: "person", terminalId: null };

/** A test `AppContext`: fake gateways, default config and an empty registry unless the
 * test passes the registry it wants to exercise. `reloadConfig` reads through the
 * `configFile` gateway, as the daemon's does. */
export function makeAppContext(
  overrides: Partial<Gateways> = {},
  registry: Registry = createRegistry([], []),
  config: Config = defaultConfig(),
  caller: CallerIdentity = TEST_CALLER,
): AppContext {
  const gateways = makeTestGateways(overrides);
  let current = config;
  return {
    gateways,
    get config() {
      return current;
    },
    paths: TEST_PATHS,
    registry,
    caller,
    shared: makeSharedUnits(),
    reloadConfig: async () => {
      const loaded = await gateways.configFile.load();
      if (loaded.ok) current = loaded.value;
      return loaded;
    },
  };
}
