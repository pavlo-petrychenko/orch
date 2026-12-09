import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  UiActionInputSchema,
  UiActionOutputSchema,
  uiActionArgs,
  formatUiAction,
  UiCloseOrchestratorUseCase,
} from "@/modules/ui/index.ts";

@Operation({
  name: "ui.closeOrchestrator",
  summary: "close an orchestrator, for a UI: JSON out",
  surfaces: ["cli", "rpc"],
  scopes: CALLER_SCOPES,
  input: UiActionInputSchema,
  output: UiActionOutputSchema,
  Handler: UiCloseOrchestratorUseCase,
  cli: {
    path: ["ui", "close-orchestrator"],
    usage: "ui close-orchestrator <name> [--agents release|close]",
    flags: [{ name: "--agents", takesValue: true }],
    hidden: true,
    mapArgs: uiActionArgs,
    render: formatUiAction,
  },
  mcp: null,
})
export class UiCloseOperation {}
