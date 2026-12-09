import type { ArgsError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import type {
  ConfigGetInput,
  ConfigGetOutput,
} from "@/modules/config/schemas/configGet.schema.ts";

/** `config get [<section>[.<key>]]`. */
export function configGetArgs(
  tokens: readonly string[],
): Result<ConfigGetInput, ArgsError> {
  const [path, extra] = tokens;
  if (extra !== undefined)
    return { ok: false, error: { message: `unexpected argument: ${extra}` } };
  return { ok: true, value: path === undefined ? {} : { path } };
}

export function formatConfigGet(output: ConfigGetOutput): readonly string[] {
  if (output.path === "" || !output.path.includes(".")) {
    return JSON.stringify(output.value, null, 2).split("\n");
  }
  return [`${output.path} = ${JSON.stringify(output.value)}`];
}
