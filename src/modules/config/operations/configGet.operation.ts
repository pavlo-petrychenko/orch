import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  configGetArgs,
  formatConfigGet,
} from "@/modules/config/formatters/configGet.formatter.ts";
import {
  ConfigGetInputSchema,
  ConfigGetOutputSchema,
} from "@/modules/config/schemas/configGet.schema.ts";
import { ConfigGetUseCase } from "@/modules/config/useCases/configGet.useCase.ts";

@Operation({
  name: "config.get",
  summary: "read a setting from config.toml, with defaults filled in",
  surfaces: ["cli", "rpc", "mcp"],
  scopes: CALLER_SCOPES,
  input: ConfigGetInputSchema,
  output: ConfigGetOutputSchema,
  Handler: ConfigGetUseCase,
  cli: {
    path: ["config", "get"],
    usage: "config get [<section>[.<key>]]",
    flags: [],
    hidden: false,
    mapArgs: configGetArgs,
    render: formatConfigGet,
  },
  mcp: {
    toolName: "orch_config_get",
    description:
      "Read orch settings from ~/.orch/config.toml: a `path` like wakes.resend_after_min, a section like wakes, or everything when `path` is left out. Every timing orch uses is here.",
  },
})
export class ConfigGetOperation {}
