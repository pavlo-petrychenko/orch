import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  formatUiToggle,
  uiToggleArgs,
} from "@/modules/ui/formatters/uiToggle.formatter.ts";
import {
  UiToggleInputSchema,
  UiToggleOutputSchema,
} from "@/modules/ui/schemas/uiToggle.schema.ts";
import { UiToggleUseCase } from "@/modules/ui/useCases/uiToggle.useCase.ts";

@Operation({
  name: "ui.toggle",
  summary: "switch Herdr to the orch layout, or back to the layout shown before it",
  surfaces: ["cli"],
  scopes: ["person"],
  input: UiToggleInputSchema,
  output: UiToggleOutputSchema,
  Handler: UiToggleUseCase,
  cli: {
    path: ["ui", "toggle"],
    usage: "ui toggle [--herdr-home <dir>]",
    flags: [{ name: "--herdr-home", takesValue: true }],
    hidden: false,
    mapArgs: uiToggleArgs,
    render: formatUiToggle,
  },
  mcp: null,
})
export class UiToggleOperation {}
