import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  formatInstall,
  installArgs,
} from "@/modules/install/formatters/install.formatter.ts";
import {
  InstallInputSchema,
  InstallOutputSchema,
} from "@/modules/install/schemas/install.schema.ts";
import { InstallUseCase } from "@/modules/install/useCases/install.useCase.ts";

@Operation({
  name: "install.run",
  summary: "add orch's hooks and MCP server to Claude Code's config, or take them out",
  surfaces: ["cli"],
  scopes: ["person"],
  input: InstallInputSchema,
  output: InstallOutputSchema,
  Handler: InstallUseCase,
  cli: {
    path: ["install"],
    usage:
      "install [--settings-file <path>] [--mcp-file <path>] [--binary <path>] [--launchd [--launchd-dir <dir>]] [--remove]",
    flags: [
      { name: "--settings-file", takesValue: true },
      { name: "--mcp-file", takesValue: true },
      { name: "--binary", takesValue: true },
      { name: "--launchd", takesValue: false },
      { name: "--launchd-dir", takesValue: true },
      { name: "--remove", takesValue: false },
    ],
    hidden: false,
    mapArgs: installArgs,
    render: formatInstall,
  },
  mcp: null,
})
export class InstallOperation {}
