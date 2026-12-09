import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  formatWakeAck,
  wakeAckArgs,
} from "@/modules/wakes/formatters/wakeAck.formatter.ts";
import {
  WakeAckInputSchema,
  WakeAckOutputSchema,
} from "@/modules/wakes/schemas/wakeAck.schema.ts";
import { WakeAckUseCase } from "@/modules/wakes/useCases/wakeAck.useCase.ts";

@Operation({
  name: "wakes.ack",
  summary: "acknowledge wakes, which stops their re-sends and the Telegram escalation",
  surfaces: ["cli", "rpc", "mcp"],
  scopes: CALLER_SCOPES,
  input: WakeAckInputSchema,
  output: WakeAckOutputSchema,
  Handler: WakeAckUseCase,
  cli: {
    path: ["wake_ack"],
    usage: "wake_ack <wake id>...",
    flags: [],
    hidden: false,
    mapArgs: wakeAckArgs,
    render: formatWakeAck,
  },
  mcp: {
    toolName: "orch_wake_ack",
    description:
      "Acknowledge wakes by id once you have handled them. Until you do, orch re-sends them at 2 and 4 minutes and then tells the user on Telegram that you are not answering.",
  },
})
export class WakeAckOperation {}
