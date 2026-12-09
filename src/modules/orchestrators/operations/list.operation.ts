import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  formatList,
  statusArgs,
} from "@/modules/orchestrators/formatters/status.formatter.ts";
import {
  StatusInputSchema,
  StatusOutputSchema,
} from "@/modules/orchestrators/schemas/status.schema.ts";
import { StatusUseCase } from "@/modules/orchestrators/useCases/status.useCase.ts";

@Operation({
  name: "orchestrators.list",
  summary: "every live agent, one line each",
  surfaces: ["cli", "rpc"],
  scopes: CALLER_SCOPES,
  input: StatusInputSchema,
  output: StatusOutputSchema,
  Handler: StatusUseCase,
  cli: {
    path: ["list"],
    usage: "list [--orchestrator <name>]",
    flags: [{ name: "--orchestrator", takesValue: true }],
    hidden: false,
    mapArgs: statusArgs,
    render: formatList,
  },
  mcp: null,
})
export class ListOperation {}
