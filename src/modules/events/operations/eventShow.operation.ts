import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  eventShowArgs,
  renderEventShow,
} from "@/modules/events/formatters/eventShow.formatter.ts";
import {
  EventShowInputSchema,
  EventShowOutputSchema,
} from "@/modules/events/schemas/eventShow.schema.ts";
import { EventShowUseCase } from "@/modules/events/useCases/eventShow.useCase.ts";

@Operation({
  name: "events.show",
  summary: "one event in full: blocks, Ask thread, answer",
  surfaces: ["cli", "rpc"],
  scopes: CALLER_SCOPES,
  input: EventShowInputSchema,
  output: EventShowOutputSchema,
  Handler: EventShowUseCase,
  cli: {
    path: ["show"],
    usage: "show <event>",
    flags: [],
    hidden: false,
    mapArgs: eventShowArgs,
    render: renderEventShow,
  },
  mcp: null,
})
export class EventShowOperation {}
