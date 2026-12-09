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
import { UiAnswerUseCase } from "@/modules/ui/useCases/uiForward.useCase.ts";

@Operation({
  name: "ui.answer",
  summary: "answer an event, for a UI: JSON out",
  surfaces: ["cli", "rpc"],
  scopes: CALLER_SCOPES,
  input: UiActionInputSchema,
  output: UiActionOutputSchema,
  Handler: UiAnswerUseCase,
  cli: {
    path: ["ui", "answer"],
    usage: "ui answer <event> [--text] [--keep-open] <option or text>",
    flags: [
      { name: "--text", takesValue: false },
      { name: "--keep-open", takesValue: false },
    ],
    hidden: true,
    mapArgs: uiActionArgs,
    render: formatUiAction,
  },
  mcp: null,
})
export class UiAnswerOperation {}
