import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import { keepArgs } from "@/modules/queue/formatters/queueArgs.formatter.ts";
import { formatQueueResult } from "@/modules/queue/formatters/queueResult.formatter.ts";
import { KeepInputSchema } from "@/modules/queue/schemas/keep.schema.ts";
import { QueueResultSchema } from "@/modules/queue/schemas/queueResult.schema.ts";
import { KeepUseCase } from "@/modules/queue/useCases/keep.useCase.ts";

@Operation({
  name: "queue.keep",
  summary: "keep a stale event so it is not removed",
  surfaces: ["cli", "rpc"],
  scopes: CALLER_SCOPES,
  input: KeepInputSchema,
  output: QueueResultSchema,
  Handler: KeepUseCase,
  cli: {
    path: ["keep"],
    usage: "keep <event>",
    flags: [],
    hidden: false,
    mapArgs: keepArgs,
    render: formatQueueResult,
  },
  mcp: null,
})
export class KeepOperation {}
