import { Operation } from "@/core/decorators/operation.decorator.ts";
import { noArgs } from "@/core/utils/args.utils.ts";
import { formatAdminRebuild } from "@/modules/journal/formatters/adminRebuild.formatter.ts";
import {
  AdminRebuildInputSchema,
  AdminRebuildOutputSchema,
} from "@/modules/journal/schemas/adminRebuild.schema.ts";
import { AdminRebuildUseCase } from "@/modules/journal/useCases/adminRebuild.useCase.ts";

@Operation({
  name: "admin.rebuild",
  summary: "empty the projections and replay the event log into them",
  surfaces: ["cli", "rpc"],
  scopes: ["person"],
  input: AdminRebuildInputSchema,
  output: AdminRebuildOutputSchema,
  Handler: AdminRebuildUseCase,
  cli: {
    path: ["admin", "rebuild"],
    usage: "admin rebuild",
    flags: [],
    hidden: false,
    mapArgs: noArgs,
    render: formatAdminRebuild,
  },
  mcp: null,
})
export class AdminRebuildOperation {}
