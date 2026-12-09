import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  askReplyArgs,
  formatAskReply,
} from "@/modules/events/formatters/eventAgentCli.formatter.ts";
import {
  EventAskReplyInputSchema,
  EventAskReplyOutputSchema,
} from "@/modules/events/schemas/eventAskReply.schema.ts";
import { EventAskReplyUseCase } from "@/modules/events/useCases/eventAskReply.useCase.ts";

@Operation({
  name: "events.ask_reply",
  summary: "answer a question the user asked on an event",
  surfaces: ["cli", "rpc", "mcp"],
  scopes: CALLER_SCOPES,
  input: EventAskReplyInputSchema,
  output: EventAskReplyOutputSchema,
  Handler: EventAskReplyUseCase,
  cli: {
    path: ["ask-reply"],
    usage: 'ask-reply <event> [--working] "<text>"',
    flags: [{ name: "--working", takesValue: false }],
    hidden: false,
    mapArgs: askReplyArgs,
    render: formatAskReply,
  },
  mcp: {
    toolName: "orch_event_ask_reply",
    description:
      'Answer a question the user asked about your event (it reached you through orch_event_wait or typed into your terminal as "The user asks on event ..."). Give the event `id` and your `text`. Asking never closes the event: the user still has to answer or resolve it, so wait again with orch_event_wait. When their question is really work for you ("look into it", "find out what we can do"), pass `working: true`: the event is handed back to you and leaves their queue, so the user is not shown it as waiting while you work. When the work is done, ask them again with orch_event_update (it goes back to them), or resolve it.',
  },
})
export class EventAskReplyOperation {}
