import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import { noArgs } from "@/core/utils/args.utils.ts";
import { formatPing } from "@/modules/meta/formatters/ping.formatter.ts";
import { PingInputSchema, PingOutputSchema } from "@/modules/meta/schemas/ping.schema.ts";
import { PingUseCase } from "@/modules/meta/useCases/ping.useCase.ts";

@Operation({
  name: "meta.ping",
  summary: "check that the daemon is up; prints its version and uptime",
  surfaces: ["cli", "rpc", "mcp"],
  scopes: CALLER_SCOPES,
  input: PingInputSchema,
  output: PingOutputSchema,
  Handler: PingUseCase,
  cli: {
    path: ["ping"],
    usage: "ping",
    flags: [],
    hidden: false,
    mapArgs: noArgs,
    render: formatPing,
  },
  mcp: {
    toolName: "orch_ping",
    description: "Check that the orch daemon is up. Returns its version, pid and uptime.",
  },
})
export class PingOperation {}
