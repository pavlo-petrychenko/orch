import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  formatRegister,
  registerArgs,
} from "@/modules/orchestrators/formatters/register.formatter.ts";
import {
  RegisterInputSchema,
  RegisterOutputSchema,
} from "@/modules/orchestrators/schemas/register.schema.ts";
import { RegisterUseCase } from "@/modules/orchestrators/useCases/register.useCase.ts";

@Operation({
  name: "orchestrators.register",
  summary: "make the Claude session in this terminal an orchestrator orch wakes",
  surfaces: ["cli", "rpc"],
  scopes: CALLER_SCOPES,
  input: RegisterInputSchema,
  output: RegisterOutputSchema,
  Handler: RegisterUseCase,
  cli: {
    path: ["register"],
    usage: "register [--name <name>] [--terminal <id>]",
    flags: [
      { name: "--name", takesValue: true },
      { name: "--terminal", takesValue: true },
    ],
    hidden: false,
    mapArgs: registerArgs,
    render: formatRegister,
  },
  mcp: null,
})
export class RegisterOperation {}
