import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  formatUiInstall,
  uiInstallArgs,
} from "@/modules/install/formatters/uiInstall.formatter.ts";
import {
  UiInstallInputSchema,
  UiInstallOutputSchema,
} from "@/modules/install/schemas/uiInstall.schema.ts";
import { UiInstallUseCase } from "@/modules/install/useCases/uiInstall.useCase.ts";

@Operation({
  name: "install.ui",
  summary: "copy the orch mod and layout into Herdr, or take them out",
  surfaces: ["cli"],
  scopes: ["person"],
  input: UiInstallInputSchema,
  output: UiInstallOutputSchema,
  Handler: UiInstallUseCase,
  cli: {
    path: ["ui", "install"],
    usage: "ui install [--herdr-home <dir>] [--binary <path>] [--remove]",
    flags: [
      { name: "--herdr-home", takesValue: true },
      { name: "--binary", takesValue: true },
      { name: "--remove", takesValue: false },
    ],
    hidden: false,
    mapArgs: uiInstallArgs,
    render: formatUiInstall,
  },
  mcp: null,
})
export class UiInstallOperation {}
