import type { Config } from "@/core/schemas/config.schema.ts";
import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { defaultConfig, parseConfigToml } from "@/core/utils/config.utils.ts";
import type { FileSystem } from "@/gateways/fs/fs.typedefs.ts";

import type { ConfigFile } from "./configFile.typedefs.ts";

export class ConfigFileAdapter implements ConfigFile {
  constructor(
    private readonly fs: FileSystem,
    private readonly configPath: AbsPath,
  ) {}

  path(): AbsPath {
    return this.configPath;
  }

  async load(): Promise<Result<Config, string>> {
    if (!(await this.fs.exists(this.configPath))) {
      return { ok: true, value: defaultConfig() };
    }
    let text: string;
    try {
      text = await this.fs.readFile(this.configPath);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      return { ok: false, error: `cannot read ${this.configPath}: ${reason}` };
    }
    const parsed = parseConfigToml(text);
    if (!parsed.ok) return { ok: false, error: `${this.configPath}: ${parsed.error}` };
    return parsed;
  }
}
