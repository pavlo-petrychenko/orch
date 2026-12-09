import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import { askArgs } from "@/modules/queue/formatters/queueArgs.formatter.ts";
import { formatQueueResult } from "@/modules/queue/formatters/queueResult.formatter.ts";
import { AskInputSchema } from "@/modules/queue/schemas/ask.schema.ts";
import { QueueResultSchema } from "@/modules/queue/schemas/queueResult.schema.ts";
import { AskUseCase } from "@/modules/queue/useCases/ask.useCase.ts";

@Operation({
  name: "queue.ask",
  summary:
    "ask a question on an event without resolving it; --hand-back takes it out of your queue",
  surfaces: ["cli", "rpc"],
  scopes: CALLER_SCOPES,
  input: AskInputSchema,
  output: QueueResultSchema,
  Handler: AskUseCase,
  cli: {
    path: ["ask"],
    usage: 'ask <event> [--hand-back] "<question>"',
    flags: [{ name: "--hand-back", takesValue: false }],
    hidden: false,
    mapArgs: askArgs,
    render: formatQueueResult,
  },
  mcp: null,
})
export class AskOperation {}
