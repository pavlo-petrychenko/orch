import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import { adoptArgs, formatAdopt } from "@/modules/agents/formatters/adopt.formatter.ts";
import {
  AdoptInputSchema,
  AdoptOutputSchema,
} from "@/modules/agents/schemas/adopt.schema.ts";
import { AdoptUseCase } from "@/modules/agents/useCases/adopt.useCase.ts";

@Operation({
  name: "agents.adopt",
  summary: "put a running Claude session in a Herdr terminal under an orchestrator",
  surfaces: ["cli", "rpc"],
  scopes: CALLER_SCOPES,
  input: AdoptInputSchema,
  output: AdoptOutputSchema,
  Handler: AdoptUseCase,
  cli: {
    path: ["adopt"],
    usage: "adopt <terminal> --orchestrator <name> [--name <agent name>]",
    flags: [
      { name: "--orchestrator", takesValue: true },
      { name: "--name", takesValue: true },
    ],
    hidden: false,
    mapArgs: adoptArgs,
    render: formatAdopt,
  },
  mcp: null,
})
export class AdoptOperation {}
