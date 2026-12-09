import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  formatGrantsList,
  grantsListArgs,
} from "@/modules/messaging/formatters/grants.formatter.ts";
import {
  GrantsListInputSchema,
  GrantsListOutputSchema,
} from "@/modules/messaging/schemas/grant.schema.ts";
import { GrantsListUseCase } from "@/modules/messaging/useCases/grantsList.useCase.ts";

@Operation({
  name: "messaging.grants_list",
  summary: "the grants in force",
  surfaces: ["cli", "rpc", "mcp"],
  scopes: CALLER_SCOPES,
  input: GrantsListInputSchema,
  output: GrantsListOutputSchema,
  Handler: GrantsListUseCase,
  cli: {
    path: ["grants"],
    usage: "grants [--agent <name>]",
    flags: [{ name: "--agent", takesValue: true }],
    hidden: false,
    mapArgs: grantsListArgs,
    render: formatGrantsList,
  },
  mcp: {
    toolName: "orch_grants_list",
    description:
      "The grants in force: what the orchestrator has recorded that an agent may do. An agent sees its own, an orchestrator its agents' (narrow with `agent`). A grant that has lapsed is not listed. Do only what a grant says, no more.",
  },
})
export class GrantsListOperation {}
