import type { Config } from "@/core/schemas/config.schema.ts";
import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";

/** Loads `config.toml` from the orch home. A missing file is a valid default config;
 * a present but invalid file is an error naming the file and the key. */
export type ConfigFile = {
  readonly path: () => AbsPath;
  readonly load: () => Promise<Result<Config, string>>;
};
