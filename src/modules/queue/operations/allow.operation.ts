import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import { allowArgs } from "@/modules/queue/formatters/queueArgs.formatter.ts";
import { formatQueueResult } from "@/modules/queue/formatters/queueResult.formatter.ts";
import { PermissionAnswerInputSchema } from "@/modules/queue/schemas/permissionAnswer.schema.ts";
import { QueueResultSchema } from "@/modules/queue/schemas/queueResult.schema.ts";
import { PermissionAnswerUseCase } from "@/modules/queue/useCases/permissionAnswer.useCase.ts";

@Operation({
  name: "queue.allow",
  summary: "let an agent run the tool it asked permission for",
  surfaces: ["cli", "rpc"],
  scopes: CALLER_SCOPES,
  input: PermissionAnswerInputSchema,
  output: QueueResultSchema,
  Handler: PermissionAnswerUseCase,
  cli: {
    path: ["allow"],
    usage: "allow <event> [--always]",
    flags: [{ name: "--always", takesValue: false }],
    hidden: false,
    mapArgs: allowArgs,
    render: formatQueueResult,
  },
  mcp: null,
})
export class AllowOperation {}
