import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  formatWakeMe,
  wakeMeArgs,
} from "@/modules/timers/formatters/wakeMe.formatter.ts";
import {
  WakeMeInputSchema,
  WakeMeOutputSchema,
} from "@/modules/timers/schemas/wakeMe.schema.ts";
import { WakeMeUseCase } from "@/modules/timers/useCases/wakeMe.useCase.ts";

@Operation({
  name: "timers.wake_me",
  summary: "wake the orchestrator later; a durable timer that survives restarts",
  surfaces: ["cli", "rpc", "mcp"],
  scopes: CALLER_SCOPES,
  input: WakeMeInputSchema,
  output: WakeMeOutputSchema,
  Handler: WakeMeUseCase,
  cli: {
    path: ["wake_me"],
    usage:
      'wake_me (--in 10m | --at <ISO time>) --reason "<why>" [--orchestrator <name>]',
    flags: [
      { name: "--in", takesValue: true },
      { name: "--at", takesValue: true },
      { name: "--reason", takesValue: true },
      { name: "--orchestrator", takesValue: true },
    ],
    hidden: false,
    mapArgs: wakeMeArgs,
    render: formatWakeMe,
  },
  mcp: {
    toolName: "orch_wake_me",
    description:
      "Schedule a wake-up for yourself instead of sleeping or polling. Give `in` (90s, 10m, 2h) or `at` (ISO 8601), and the `reason` you will be reminded of. orch types the reminder into your terminal when it is due.",
  },
})
export class WakeMeOperation {}
