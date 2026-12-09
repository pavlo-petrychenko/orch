import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  configSetArgs,
  formatConfigSet,
} from "@/modules/config/formatters/configSet.formatter.ts";
import {
  ConfigSetInputSchema,
  ConfigSetOutputSchema,
} from "@/modules/config/schemas/configSet.schema.ts";
import { ConfigSetUseCase } from "@/modules/config/useCases/configSet.useCase.ts";

@Operation({
  name: "config.set",
  summary: "change one setting in config.toml; validated, written atomically, reloaded",
  surfaces: ["cli", "rpc", "mcp"],
  scopes: CALLER_SCOPES,
  input: ConfigSetInputSchema,
  output: ConfigSetOutputSchema,
  Handler: ConfigSetUseCase,
  cli: {
    path: ["config", "set"],
    usage: "config set <section>.<key> <value>",
    flags: [],
    hidden: false,
    mapArgs: configSetArgs,
    render: formatConfigSet,
  },
  mcp: {
    toolName: "orch_config_set",
    description:
      "Change one orch setting, `path` like wakes.coalesce_s and a JSON `value` (null removes it, which restores the default). An invalid value is refused and nothing is written. The daemon uses the new value at once.",
  },
})
export class ConfigSetOperation {}
