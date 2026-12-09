import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import { noArgs } from "@/core/utils/args.utils.ts";
import { formatVersion } from "@/modules/meta/formatters/version.formatter.ts";
import {
  VersionInputSchema,
  VersionOutputSchema,
} from "@/modules/meta/schemas/version.schema.ts";
import { VersionUseCase } from "@/modules/meta/useCases/version.useCase.ts";

@Operation({
  name: "meta.version",
  summary: "print this binary's version",
  surfaces: ["cli"],
  scopes: CALLER_SCOPES,
  input: VersionInputSchema,
  output: VersionOutputSchema,
  Handler: VersionUseCase,
  cli: {
    path: ["version"],
    usage: "version",
    flags: [],
    hidden: false,
    mapArgs: noArgs,
    render: formatVersion,
  },
  mcp: null,
})
export class VersionOperation {}
