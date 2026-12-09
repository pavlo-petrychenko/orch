import type { JsonRecord, JsonValue } from "@/core/types/json.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { ConfigRecordSchema } from "@/modules/config/schemas/configGet.schema.ts";

export type ConfigKeyPath = { readonly section: string; readonly key: string };

const PATH = /^([a-z][a-z0-9_]*)\.([a-z][a-z0-9_]*)$/;

/** `wakes.coalesce_s` as section and key. Every setting lives one level deep. */
export function parseConfigPath(path: string): Result<ConfigKeyPath, string> {
  const match = PATH.exec(path);
  if (match === null) {
    return {
      ok: false,
      error: `a config path is <section>.<key>, like wakes.coalesce_s; got "${path}"`,
    };
  }
  return { ok: true, value: { section: match[1] ?? "", key: match[2] ?? "" } };
}

function asRecord(value: JsonValue | undefined): JsonRecord {
  const parsed = ConfigRecordSchema.safeParse(value);
  return parsed.success ? parsed.data : {};
}

/** The value at `section` or `section.key`, or undefined when there is none. */
export function readConfigPath(config: JsonRecord, path: string): JsonValue | undefined {
  const [section, key, ...rest] = path.split(".");
  if (section === undefined || rest.length > 0) return undefined;
  const sectionValue = config[section];
  if (key === undefined) return sectionValue;
  return asRecord(sectionValue)[key];
}

/** A copy of `config` with `section.key` set, or removed when `value` is null. */
export function writeConfigPath(
  config: JsonRecord,
  path: ConfigKeyPath,
  value: JsonValue,
): JsonRecord {
  const section = { ...asRecord(config[path.section]) };
  if (value === null) delete section[path.key];
  else section[path.key] = value;
  return { ...config, [path.section]: section };
}
