import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import { answerArgs } from "@/modules/queue/formatters/queueArgs.formatter.ts";
import { formatQueueResult } from "@/modules/queue/formatters/queueResult.formatter.ts";
import { AnswerInputSchema } from "@/modules/queue/schemas/answer.schema.ts";
import { QueueResultSchema } from "@/modules/queue/schemas/queueResult.schema.ts";
import { AnswerUseCase } from "@/modules/queue/useCases/answer.useCase.ts";

@Operation({
  name: "queue.answer",
  summary:
    "answer an event with an option or text; --keep-open hands it back instead of closing it",
  surfaces: ["cli", "rpc"],
  scopes: CALLER_SCOPES,
  input: AnswerInputSchema,
  output: QueueResultSchema,
  Handler: AnswerUseCase,
  cli: {
    path: ["answer"],
    usage: "answer <event> [--text] [--keep-open] <option or text>",
    flags: [
      { name: "--text", takesValue: false },
      { name: "--keep-open", takesValue: false },
    ],
    hidden: false,
    mapArgs: answerArgs,
    render: formatQueueResult,
  },
  mcp: null,
})
export class AnswerOperation {}
