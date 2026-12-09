import type { ArgsError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { jsonOrString } from "@/core/utils/args.utils.ts";
import type {
  ConfigSetInput,
  ConfigSetOutput,
} from "@/modules/config/schemas/configSet.schema.ts";

/** `config set <section>.<key> <value>`. */
export function configSetArgs(
  tokens: readonly string[],
): Result<ConfigSetInput, ArgsError> {
  const [path, value, extra] = tokens;
  if (path === undefined || value === undefined || extra !== undefined) {
    return { ok: false, error: { message: "expected <section>.<key> <value>" } };
  }
  return { ok: true, value: { path, value: jsonOrString(value) } };
}

export function formatConfigSet(output: ConfigSetOutput): readonly string[] {
  return [
    `${output.path} = ${JSON.stringify(output.value)} (was ${JSON.stringify(output.previous)})`,
  ];
}
