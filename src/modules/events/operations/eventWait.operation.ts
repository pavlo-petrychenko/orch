import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  eventWaitArgs,
  formatEventWait,
} from "@/modules/events/formatters/eventAgentCli.formatter.ts";
import {
  EventWaitInputSchema,
  EventWaitOutputSchema,
} from "@/modules/events/schemas/eventWait.schema.ts";
import { EventWaitUseCase } from "@/modules/events/useCases/eventWait.useCase.ts";

@Operation({
  name: "events.wait",
  summary: "block until the user answers an event, asks on it, or it ends",
  surfaces: ["cli", "rpc", "mcp"],
  scopes: CALLER_SCOPES,
  input: EventWaitInputSchema,
  output: EventWaitOutputSchema,
  Handler: EventWaitUseCase,
  cli: {
    path: ["event-wait"],
    usage: "event-wait <event> [--timeout <seconds>]",
    flags: [{ name: "--timeout", takesValue: true }],
    hidden: false,
    longRunning: true,
    mapArgs: eventWaitArgs,
    render: formatEventWait,
  },
  mcp: {
    toolName: "orch_event_wait",
    longRunning: true,
    description:
      'Wait for the user\'s answer to an event you raised. Returns when the user answers (the answer is in the result: act on it), when the user asks you something on the event (reply with orch_event_ask_reply, then wait again), when the event is closed or removed, when another agent or the orchestrator writes to you (status "message": the words are in `message`; read them, then wait again), when the event is handed back to you (status "handed_back": do the work, then ask the user again with orch_event_update, or resolve it), or after `timeout` seconds with status "timeout" (the event stays open: call again). Do other work first when you can; this call blocks. A long wait is normal: it moves to the background by itself and the answer wakes you.',
  },
})
export class EventWaitOperation {}
