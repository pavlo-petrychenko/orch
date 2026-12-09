import { parse as parseToml } from "smol-toml";

import { Service } from "@/core/base/service.base.ts";
import { ConfigFileSchema } from "@/core/schemas/config.schema.ts";
import type { JsonRecord } from "@/core/types/json.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { joinAbs } from "@/core/utils/paths.utils.ts";
import { describeIssues } from "@/core/utils/zod.utils.ts";
import { ConfigRecordSchema } from "@/modules/config/schemas/configGet.schema.ts";

const FILE_MODE = 0o600;

/** `config.toml` as text and as its raw TOML table, and the atomic write: a temp file
 * in the same folder, then a rename, so a crash never leaves half a config. */
export class ConfigFileTextService extends Service {
  async read(): Promise<string> {
    const { fs } = this.gateways;
    const path = this.ctx.paths.config;
    return (await fs.exists(path)) ? fs.readFile(path) : "";
  }

  parse(text: string): Result<JsonRecord, string> {
    try {
      const table = ConfigRecordSchema.safeParse(
        JSON.parse(JSON.stringify(parseToml(text))),
      );
      if (!table.success) return { ok: false, error: describeIssues(table.error) };
      return { ok: true, value: table.data };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      return { ok: false, error: `invalid TOML: ${reason}` };
    }
  }

  /** The raw table with every default filled in, as JSON, or why it is invalid. */
  effective(table: JsonRecord): Result<JsonRecord, string> {
    const checked = ConfigFileSchema.safeParse(table);
    if (!checked.success) return { ok: false, error: describeIssues(checked.error) };
    return {
      ok: true,
      value: ConfigRecordSchema.parse(JSON.parse(JSON.stringify(checked.data))),
    };
  }

  async write(text: string): Promise<void> {
    const { fs } = this.gateways;
    const { home, config } = this.ctx.paths;
    const temp = joinAbs(home, `.config.toml.${this.gateways.proc.currentPid()}.tmp`);
    await fs.mkdir(home);
    await fs.writeFile(temp, text);
    await fs.chmod(temp, FILE_MODE);
    await fs.rename(temp, config);
  }
}
