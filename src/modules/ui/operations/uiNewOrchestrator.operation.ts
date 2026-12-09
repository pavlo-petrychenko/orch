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
import { UiNewOrchestratorUseCase } from "@/modules/ui/useCases/uiForward.useCase.ts";

@Operation({
  name: "ui.newOrchestrator",
  summary: "create an orchestrator, for a UI: JSON out",
  surfaces: ["cli", "rpc"],
  scopes: CALLER_SCOPES,
  input: UiActionInputSchema,
  output: UiActionOutputSchema,
  Handler: UiNewOrchestratorUseCase,
  cli: {
    path: ["ui", "new-orchestrator"],
    usage:
      "ui new-orchestrator <name> --workspace <id|dir> [--scope <repo>]... [--model opus|fable]",
    flags: [
      { name: "--workspace", takesValue: true },
      { name: "--scope", takesValue: true },
      { name: "--model", takesValue: true },
    ],
    hidden: true,
    mapArgs: uiActionArgs,
    render: formatUiAction,
  },
  mcp: null,
})
export class UiNewOrchestratorOperation {}
