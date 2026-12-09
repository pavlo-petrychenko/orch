import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  formatRename,
  renameArgs,
} from "@/modules/agents/formatters/rename.formatter.ts";
import {
  RenameInputSchema,
  RenameOutputSchema,
} from "@/modules/agents/schemas/rename.schema.ts";
import { RenameUseCase } from "@/modules/agents/useCases/rename.useCase.ts";

@Operation({
  name: "agents.rename",
  summary: "change the name of an agent, or with --orchestrator of an orchestrator",
  surfaces: ["cli", "rpc"],
  scopes: CALLER_SCOPES,
  input: RenameInputSchema,
  output: RenameOutputSchema,
  Handler: RenameUseCase,
  cli: {
    path: ["rename"],
    usage: "rename <agent> <new name> [--orchestrator]",
    flags: [{ name: "--orchestrator", takesValue: false }],
    hidden: false,
    mapArgs: renameArgs,
    render: formatRename,
  },
  mcp: null,
})
export class RenameOperation {}
