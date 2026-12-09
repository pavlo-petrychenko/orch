import type { Config } from "@/core/schemas/config.schema.ts";
import type { CallerScope } from "@/core/types/operation.typedefs.ts";
import type { OrchPaths } from "@/core/types/paths.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import type { Gateways } from "@/gateways/gateways.typedefs.ts";

import type { Registry } from "./registry.typedefs.ts";

/** Who a call comes from: the scope its connection declared in `hello`, and the Herdr
 * terminal it speaks for, if any. */
export type CallerIdentity = {
  readonly scope: CallerScope;
  readonly terminalId: string | null;
};

/** Instances that live as long as the process, one per class, shared by every call's
 * context: what the daemon keeps in memory between calls (who owns which terminal,
 * texts it typed, the Stop gate's counters). */
export interface SharedUnits {
  readonly get: <T>(key: SharedKey<T>, make: () => T) => T;
}

/** A shared unit is keyed by its class. */
export type SharedKey<T> = new (ctx: AppContext) => T;

/** The dependency-injection context every use case, service, repository and
 * projection is constructed with. `config` is read on every access, so a long-lived
 * unit sees what `reloadConfig` loaded. */
export interface AppContext {
  readonly gateways: Gateways;
  readonly config: Config;
  readonly paths: OrchPaths;
  readonly registry: Registry;
  readonly caller: CallerIdentity;
  readonly reloadConfig: () => Promise<Result<Config, string>>;
  readonly shared: SharedUnits;
}
