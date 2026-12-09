import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  formatUiAction,
  uiActionArgs,
} from "@/modules/ui/formatters/uiAction.formatter.ts";
import {
  UiActionInputSchema,
  UiActionOutputSchema,
} from "@/modules/ui/schemas/uiAction.schema.ts";
import { UiOpenAgentUseCase } from "@/modules/ui/useCases/uiOpenAgent.useCase.ts";

@Operation({
  name: "ui.openAgent",
  summary: "where an agent's session is now, for a UI: JSON out",
  surfaces: ["cli", "rpc"],
  scopes: CALLER_SCOPES,
  input: UiActionInputSchema,
  output: UiActionOutputSchema,
  Handler: UiOpenAgentUseCase,
  cli: {
    path: ["ui", "open-agent"],
    usage: "ui open-agent <agent> [orchestrator id]",
    flags: [],
    hidden: true,
    mapArgs: uiActionArgs,
    render: formatUiAction,
  },
  mcp: null,
})
export class UiOpenAgentOperation {}
