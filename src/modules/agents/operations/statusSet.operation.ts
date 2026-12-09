import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  formatStatusSet,
  statusSetArgs,
} from "@/modules/agents/formatters/statusSet.formatter.ts";
import {
  StatusSetInputSchema,
  StatusSetOutputSchema,
} from "@/modules/agents/schemas/statusSet.schema.ts";
import { StatusSetUseCase } from "@/modules/agents/useCases/statusSet.useCase.ts";

@Operation({
  name: "agents.status_set",
  summary: "declare how the agent's current turn ends",
  surfaces: ["cli", "rpc", "mcp"],
  scopes: CALLER_SCOPES,
  input: StatusSetInputSchema,
  output: StatusSetOutputSchema,
  Handler: StatusSetUseCase,
  cli: {
    path: ["status-set"],
    usage: 'status-set <done|need_orchestrator|background> [--until 45m] [--note "..."]',
    flags: [
      { name: "--until", takesValue: true },
      { name: "--note", takesValue: true },
    ],
    hidden: false,
    mapArgs: statusSetArgs,
    render: formatStatusSet,
  },
  mcp: {
    toolName: "orch_status_set",
    description:
      "Declare how this turn ends, right before you stop: `done` (the task or step is finished), `need_orchestrator` (you need a decision or input), or `background` (your own subagents or shells keep running; give `until`, e.g. 45m, default 30m). Put what the orchestrator needs to know in `note`. orch wakes your orchestrator when the turn ends.",
  },
})
export class StatusSetOperation {}
