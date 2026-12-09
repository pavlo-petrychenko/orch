import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import { formatNew, newArgs } from "@/modules/orchestrators/formatters/new.formatter.ts";
import {
  NewInputSchema,
  NewOutputSchema,
} from "@/modules/orchestrators/schemas/new.schema.ts";
import { NewUseCase } from "@/modules/orchestrators/useCases/new.useCase.ts";

@Operation({
  name: "orchestrators.new",
  summary: "create an orchestrator and start it in a new Herdr space",
  surfaces: ["cli", "rpc", "mcp"],
  scopes: CALLER_SCOPES,
  input: NewInputSchema,
  output: NewOutputSchema,
  Handler: NewUseCase,
  cli: {
    path: ["new"],
    usage: "new <name> --workspace <id|dir> [--scope <repo>]... [--model opus|fable]",
    flags: [
      { name: "--workspace", takesValue: true },
      { name: "--scope", takesValue: true },
      { name: "--model", takesValue: true },
    ],
    hidden: false,
    mapArgs: newArgs,
    render: formatNew,
  },
  mcp: {
    toolName: "orchestrator_new",
    description:
      "Create a new orchestrator named `name` (lower-case, digits, '-') that works in `workspace`: a workspace id from the config (`orch config get workspaces`), `other` (no workspace: its own home folder), or a folder. The git repos directly under a workspace are its scope; `scope` adds more. `model` (`opus` or `fable`) picks the Claude model; leave it out to use the configured one. orch writes its home (CLAUDE.md, notes/, todo.md), starts it in a new Herdr space and keeps it running.",
  },
})
export class NewOperation {}
