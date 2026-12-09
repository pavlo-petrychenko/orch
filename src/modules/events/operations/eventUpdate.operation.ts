import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  EventUpdateInputSchema,
  EventUpdateOutputSchema,
} from "@/modules/events/schemas/eventUpdate.schema.ts";
import { EventUpdateUseCase } from "@/modules/events/useCases/eventUpdate.useCase.ts";

@Operation({
  name: "events.update",
  summary:
    "change an event the user has not answered yet, or ask again on a handed-back one",
  surfaces: ["rpc", "mcp"],
  scopes: CALLER_SCOPES,
  input: EventUpdateInputSchema,
  output: EventUpdateOutputSchema,
  Handler: EventUpdateUseCase,
  cli: null,
  mcp: {
    toolName: "orch_event_update",
    description:
      'Change an event you raised while the user has not answered it: a new `title`, `line`, `priority`, or the whole `blocks` list (it replaces the old one and must still hold the blocks the kind requires). Updating also tells orch the event is still wanted, so it is not removed as stale. Use it when facts change; do not raise a second event for the same thing. It is also how you ask the user again on an event that is handed back to you (the user answered with "keep open" or asked for work first): send the new blocks or options with what you found; the event waits on them again and the user is notified. As an orchestrator you may do this for an event that is handed back to one of your agents, which may be gone: their words were work for you then.',
  },
})
export class EventUpdateOperation {}
