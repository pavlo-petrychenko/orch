import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  eventListArgs,
  renderEventList,
} from "@/modules/events/formatters/eventList.formatter.ts";
import {
  EventListInputSchema,
  EventListOutputSchema,
} from "@/modules/events/schemas/eventList.schema.ts";
import { EventListUseCase } from "@/modules/events/useCases/eventList.useCase.ts";

@Operation({
  name: "events.list",
  summary: "what waits on the user, highest priority first",
  surfaces: ["cli", "rpc", "mcp"],
  scopes: CALLER_SCOPES,
  input: EventListInputSchema,
  output: EventListOutputSchema,
  Handler: EventListUseCase,
  cli: {
    path: ["queue"],
    usage: "queue [--orchestrator <name>] [--all]",
    flags: [
      { name: "--orchestrator", takesValue: true },
      { name: "--all", takesValue: false },
    ],
    hidden: false,
    mapArgs: eventListArgs,
    render: renderEventList,
  },
  mcp: {
    toolName: "orch_event_list",
    description:
      "List your own events that are not closed yet, with their state, so you do not raise one twice. `all` adds the ones closed in the last day.",
  },
})
export class EventListOperation {}
