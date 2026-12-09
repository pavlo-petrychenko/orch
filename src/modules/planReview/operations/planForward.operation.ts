import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  planForwardArgs,
  renderPlanForward,
} from "@/modules/planReview/formatters/plans.formatter.ts";
import {
  PlanForwardInputSchema,
  PlanForwardOutputSchema,
} from "@/modules/planReview/schemas/planForward.schema.ts";
import { PlanForwardUseCase } from "@/modules/planReview/useCases/planForward.useCase.ts";

@Operation({
  name: "plans.forward",
  summary: "send a plan the orchestrator has reviewed to the user now",
  surfaces: ["cli", "rpc"],
  scopes: CALLER_SCOPES,
  input: PlanForwardInputSchema,
  output: PlanForwardOutputSchema,
  Handler: PlanForwardUseCase,
  cli: {
    path: ["plans", "forward"],
    usage: "plans forward <event>",
    flags: [],
    hidden: false,
    mapArgs: planForwardArgs,
    render: renderPlanForward,
  },
  mcp: null,
})
export class PlanForwardOperation {}
