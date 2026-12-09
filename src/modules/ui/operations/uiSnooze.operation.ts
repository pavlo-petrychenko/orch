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
import { UiSnoozeUseCase } from "@/modules/ui/useCases/uiForward.useCase.ts";

@Operation({
  name: "ui.snooze",
  summary: "snooze an event, for a UI: JSON out",
  surfaces: ["cli", "rpc"],
  scopes: CALLER_SCOPES,
  input: UiActionInputSchema,
  output: UiActionOutputSchema,
  Handler: UiSnoozeUseCase,
  cli: {
    path: ["ui", "snooze"],
    usage: "ui snooze <event> <duration>",
    flags: [],
    hidden: true,
    mapArgs: uiActionArgs,
    render: formatUiAction,
  },
  mcp: null,
})
export class UiSnoozeOperation {}
