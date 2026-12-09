import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  formatReassignEvents,
  reassignEventsArgs,
} from "@/modules/agents/formatters/reassignEvents.formatter.ts";
import {
  ReassignEventsInputSchema,
  ReassignEventsOutputSchema,
} from "@/modules/agents/schemas/reassignEvents.schema.ts";
import { ReassignEventsUseCase } from "@/modules/agents/useCases/reassignEvents.useCase.ts";

@Operation({
  name: "agents.reassignEvents",
  summary:
    "hand the live events and Ask threads of a released or closed agent to a live agent of the same orchestrator",
  surfaces: ["cli", "rpc"],
  scopes: ["person"],
  input: ReassignEventsInputSchema,
  output: ReassignEventsOutputSchema,
  Handler: ReassignEventsUseCase,
  cli: {
    path: ["admin", "reassign-events"],
    usage: "admin reassign-events <from agent> <to agent>",
    flags: [],
    hidden: false,
    mapArgs: reassignEventsArgs,
    render: formatReassignEvents,
  },
  mcp: null,
})
export class ReassignEventsOperation {}
