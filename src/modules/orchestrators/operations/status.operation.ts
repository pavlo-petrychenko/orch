import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  formatStatus,
  statusArgs,
} from "@/modules/orchestrators/formatters/status.formatter.ts";
import {
  StatusInputSchema,
  StatusOutputSchema,
} from "@/modules/orchestrators/schemas/status.schema.ts";
import { StatusUseCase } from "@/modules/orchestrators/useCases/status.useCase.ts";

@Operation({
  name: "orchestrators.status",
  summary: "orchestrators, their open wakes and their agents' states",
  surfaces: ["cli", "rpc", "mcp"],
  scopes: CALLER_SCOPES,
  input: StatusInputSchema,
  output: StatusOutputSchema,
  Handler: StatusUseCase,
  cli: {
    path: ["status"],
    usage: "status [--orchestrator <name>]",
    flags: [{ name: "--orchestrator", takesValue: true }],
    hidden: false,
    mapArgs: statusArgs,
    render: formatStatus,
  },
  mcp: {
    toolName: "orch_status",
    description:
      "Your agents and their states (working, turn_ended, background, waiting_person, waiting_permission, waiting_external, stalled, lost), how long each has been in it, when its deadline is, and your open wakes.",
  },
})
export class StatusOperation {}
