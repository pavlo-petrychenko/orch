import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import { noArgs } from "@/core/utils/args.utils.ts";
import { formatHelp } from "@/modules/meta/formatters/help.formatter.ts";
import { HelpInputSchema, HelpOutputSchema } from "@/modules/meta/schemas/help.schema.ts";
import { HelpUseCase } from "@/modules/meta/useCases/help.useCase.ts";

@Operation({
  name: "meta.help",
  summary: "list the commands",
  surfaces: ["cli"],
  scopes: CALLER_SCOPES,
  input: HelpInputSchema,
  output: HelpOutputSchema,
  Handler: HelpUseCase,
  cli: {
    path: ["help"],
    usage: "help",
    flags: [],
    hidden: false,
    mapArgs: noArgs,
    render: formatHelp,
  },
  mcp: null,
})
export class HelpOperation {}
