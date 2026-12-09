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
import { UiAskUseCase } from "@/modules/ui/useCases/uiForward.useCase.ts";

@Operation({
  name: "ui.ask",
  summary: "ask on an event without answering it, for a UI: JSON out",
  surfaces: ["cli", "rpc"],
  scopes: CALLER_SCOPES,
  input: UiActionInputSchema,
  output: UiActionOutputSchema,
  Handler: UiAskUseCase,
  cli: {
    path: ["ui", "ask"],
    usage: 'ui ask <event> [--hand-back] "<question>"',
    flags: [{ name: "--hand-back", takesValue: false }],
    hidden: true,
    mapArgs: uiActionArgs,
    render: formatUiAction,
  },
  mcp: null,
})
export class UiAskOperation {}
