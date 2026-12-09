import { CALLER_SCOPES } from "@/core/constants/protocol.constants.ts";
import { Operation } from "@/core/decorators/operation.decorator.ts";
import {
  plansSyncArgs,
  renderPlansSync,
} from "@/modules/planReview/formatters/plans.formatter.ts";
import {
  PlansSyncInputSchema,
  PlansSyncOutputSchema,
} from "@/modules/planReview/schemas/plansSync.schema.ts";
import { PlansSyncUseCase } from "@/modules/planReview/useCases/plansSync.useCase.ts";

@Operation({
  name: "plans.sync",
  summary: "make the queue agree with plan review's list of plans, now",
  surfaces: ["cli", "rpc"],
  scopes: CALLER_SCOPES,
  input: PlansSyncInputSchema,
  output: PlansSyncOutputSchema,
  Handler: PlansSyncUseCase,
  cli: {
    path: ["plans", "sync"],
    usage: "plans sync [--dry-run]",
    flags: [{ name: "--dry-run", takesValue: false }],
    hidden: false,
    mapArgs: plansSyncArgs,
    render: renderPlansSync,
  },
  mcp: null,
})
export class PlansSyncOperation {}
