import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  EventCreateInputSchema,
  EventCreateOutputSchema,
} from "@/modules/events/schemas/eventCreate.schema.ts";
import { EventCreateUseCase } from "@/modules/events/useCases/eventCreate.useCase.ts";
import { describeEventCreate } from "@/modules/events/utils/eventDescription.utils.ts";

@Operation({
  name: "events.create",
  summary: "put an item in front of the user",
  surfaces: ["rpc", "mcp"],
  scopes: CALLER_SCOPES,
  input: EventCreateInputSchema,
  output: EventCreateOutputSchema,
  Handler: EventCreateUseCase,
  cli: null,
  mcp: { toolName: "orch_event_create", description: describeEventCreate() },
})
export class EventCreateOperation {}
