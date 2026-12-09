import type { Config } from "@/core/schemas/config.schema.ts";
import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { defaultConfig, parseConfigToml } from "@/core/utils/config.utils.ts";
import type { ConfigFile } from "@/gateways/configFile/configFile.typedefs.ts";
import type { FileSystem } from "@/gateways/fs/fs.typedefs.ts";

/** A `ConfigFile` that returns a fixed result without reading a disk. */
export function makeConfigFileFake(
  path: AbsPath,
  result: Result<Config, string> = { ok: true, value: defaultConfig() },
): ConfigFile {
  return { path: () => path, load: () => Promise.resolve(result) };
}

/** A `ConfigFile` that parses whatever the fake file system holds at `path`, so a test
 * that edits the file sees the edit on the next `load`. */
export function makeConfigFileOverFs(path: AbsPath, fs: FileSystem): ConfigFile {
  return {
    path: () => path,
    load: async () =>
      (await fs.exists(path))
        ? parseConfigToml(await fs.readFile(path))
        : { ok: true, value: defaultConfig() },
  };
}
