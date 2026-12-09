import { parse as parseToml } from "smol-toml";

import { ConfigSchema } from "@/core/schemas/config.schema.ts";
import type { Config } from "@/core/schemas/config.schema.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { describeIssues } from "@/core/utils/zod.utils.ts";

/** An empty file is a valid config: every key has a default. */
export function parseConfigToml(text: string): Result<Config, string> {
  try {
    const parsed = ConfigSchema.safeParse(parseToml(text));
    if (!parsed.success) return { ok: false, error: describeIssues(parsed.error) };
    return { ok: true, value: parsed.data };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { ok: false, error: `invalid TOML: ${reason}` };
  }
}

export function defaultConfig(): Config {
  return ConfigSchema.parse({});
}
