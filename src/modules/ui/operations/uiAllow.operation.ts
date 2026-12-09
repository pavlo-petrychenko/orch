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
import { UiAllowUseCase } from "@/modules/ui/useCases/uiForward.useCase.ts";

@Operation({
  name: "ui.allow",
  summary: "allow a permission, for a UI: JSON out",
  surfaces: ["cli", "rpc"],
  scopes: CALLER_SCOPES,
  input: UiActionInputSchema,
  output: UiActionOutputSchema,
  Handler: UiAllowUseCase,
  cli: {
    path: ["ui", "allow"],
    usage: "ui allow <event> [--always]",
    flags: [{ name: "--always", takesValue: false }],
    hidden: true,
    mapArgs: uiActionArgs,
    render: formatUiAction,
  },
  mcp: null,
})
export class UiAllowOperation {}
