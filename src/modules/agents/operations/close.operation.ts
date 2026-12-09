import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import { closeArgs, formatClose } from "@/modules/agents/formatters/close.formatter.ts";
import {
  CloseInputSchema,
  CloseOutputSchema,
} from "@/modules/agents/schemas/close.schema.ts";
import { CloseUseCase } from "@/modules/agents/useCases/close.useCase.ts";

@Operation({
  name: "agents.close",
  summary: "archive an agent's transcript, end its session and stop supervising it",
  surfaces: ["cli", "rpc", "mcp"],
  scopes: CALLER_SCOPES,
  input: CloseInputSchema,
  output: CloseOutputSchema,
  Handler: CloseUseCase,
  cli: {
    path: ["close"],
    usage: "close <agent> [--remove-worktree] [--orchestrator <name>]",
    flags: [
      { name: "--remove-worktree", takesValue: false },
      { name: "--orchestrator", takesValue: true },
    ],
    hidden: false,
    mapArgs: closeArgs,
    render: formatClose,
  },
  mcp: {
    toolName: "agent_close",
    description:
      "Close an agent whose work is done (its PR merged, or the user says so): orch archives its transcript, kills its terminal and closes its space. Its worktree stays unless `remove_worktree` is true, and a worktree with uncommitted changes always stays. Write what it left undone to your todo.md first.",
  },
})
export class CloseOperation {}
