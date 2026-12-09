import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import { snoozeArgs } from "@/modules/queue/formatters/queueArgs.formatter.ts";
import { formatQueueResult } from "@/modules/queue/formatters/queueResult.formatter.ts";
import { QueueResultSchema } from "@/modules/queue/schemas/queueResult.schema.ts";
import { SnoozeInputSchema } from "@/modules/queue/schemas/snooze.schema.ts";
import { SnoozeUseCase } from "@/modules/queue/useCases/snooze.useCase.ts";

@Operation({
  name: "queue.snooze",
  summary: "hide an event from the pings for a while",
  surfaces: ["cli", "rpc"],
  scopes: CALLER_SCOPES,
  input: SnoozeInputSchema,
  output: QueueResultSchema,
  Handler: SnoozeUseCase,
  cli: {
    path: ["snooze"],
    usage: "snooze <event> <duration>",
    flags: [],
    hidden: false,
    mapArgs: snoozeArgs,
    render: formatQueueResult,
  },
  mcp: null,
})
export class SnoozeOperation {}
