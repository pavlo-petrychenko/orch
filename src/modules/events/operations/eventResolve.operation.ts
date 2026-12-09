import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  eventResolveArgs,
  formatEventResolve,
} from "@/modules/events/formatters/eventResolve.formatter.ts";
import {
  EventResolveInputSchema,
  EventResolveOutputSchema,
} from "@/modules/events/schemas/eventResolve.schema.ts";
import { EventResolveUseCase } from "@/modules/events/useCases/eventResolve.useCase.ts";

@Operation({
  name: "events.resolve",
  summary: "close an event with a reason",
  surfaces: ["cli", "rpc", "mcp"],
  scopes: CALLER_SCOPES,
  input: EventResolveInputSchema,
  output: EventResolveOutputSchema,
  Handler: EventResolveUseCase,
  cli: {
    path: ["resolve"],
    aliases: [["event-resolve"]],
    usage: "resolve <event> [reason]",
    flags: [],
    hidden: false,
    mapArgs: eventResolveArgs,
    render: formatEventResolve,
  },
  mcp: {
    toolName: "orch_event_resolve",
    description:
      "Close an event you raised because it no longer needs the user (the problem went away, you solved it yourself, the user answered you in the terminal). Give a short `reason`; it shows in Activity. Closing an event that is already closed is not an error.",
  },
})
export class EventResolveOperation {}
