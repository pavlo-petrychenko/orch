import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  archiveArgs,
  formatArchive,
} from "@/modules/orchestrators/formatters/archive.formatter.ts";
import {
  ArchiveInputSchema,
  ArchiveOutputSchema,
} from "@/modules/orchestrators/schemas/archive.schema.ts";
import { ArchiveUseCase } from "@/modules/orchestrators/useCases/archive.useCase.ts";

@Operation({
  name: "orchestrators.archive",
  summary: "stop supervising an orchestrator and drop it from the board",
  surfaces: ["cli", "rpc"],
  scopes: CALLER_SCOPES,
  input: ArchiveInputSchema,
  output: ArchiveOutputSchema,
  Handler: ArchiveUseCase,
  cli: {
    path: ["archive"],
    usage: "archive <name>",
    flags: [],
    hidden: false,
    mapArgs: archiveArgs,
    render: formatArchive,
  },
  mcp: null,
})
export class ArchiveOperation {}
