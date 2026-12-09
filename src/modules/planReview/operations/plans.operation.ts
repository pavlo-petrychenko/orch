import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  plansArgs,
  renderPlans,
} from "@/modules/planReview/formatters/plans.formatter.ts";
import {
  PlansInputSchema,
  PlansOutputSchema,
} from "@/modules/planReview/schemas/plans.schema.ts";
import { PlansUseCase } from "@/modules/planReview/useCases/plans.useCase.ts";

@Operation({
  name: "plans.list",
  summary: "the plans waiting in plan review, with the link that opens each",
  surfaces: ["cli", "rpc"],
  scopes: CALLER_SCOPES,
  input: PlansInputSchema,
  output: PlansOutputSchema,
  Handler: PlansUseCase,
  cli: {
    path: ["plans"],
    usage: "plans [--orchestrator <name>]",
    flags: [{ name: "--orchestrator", takesValue: true }],
    hidden: false,
    mapArgs: plansArgs,
    render: renderPlans,
  },
  mcp: null,
})
export class PlansOperation {}
