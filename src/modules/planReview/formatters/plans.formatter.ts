import type { ArgsError } from "@/core/types/operation.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { flagValue, hasFlag } from "@/core/utils/args.utils.ts";
import { formatDurationMs } from "@/core/utils/duration.utils.ts";
import type {
  PlanForwardInput,
  PlanForwardOutput,
} from "@/modules/planReview/schemas/planForward.schema.ts";
import type {
  PlansInput,
  PlansOutput,
} from "@/modules/planReview/schemas/plans.schema.ts";
import type {
  PlansSyncInput,
  PlansSyncOutput,
} from "@/modules/planReview/schemas/plansSync.schema.ts";

/** `plans [--orchestrator <name>]`. */
export function plansArgs(tokens: readonly string[]): Result<PlansInput, ArgsError> {
  const orchestrator = flagValue(tokens, "--orchestrator");
  return { ok: true, value: orchestrator === null ? {} : { orchestrator } };
}

/** `plans sync [--dry-run]`. */
export function plansSyncArgs(
  tokens: readonly string[],
): Result<PlansSyncInput, ArgsError> {
  return { ok: true, value: hasFlag(tokens, "--dry-run") ? { dryRun: true } : {} };
}

/** `plans forward <event>`. */
export function planForwardArgs(
  tokens: readonly string[],
): Result<PlanForwardInput, ArgsError> {
  const [id, extra] = tokens;
  if (id === undefined || extra !== undefined) {
    return { ok: false, error: { message: "usage: plans forward <event>" } };
  }
  return { ok: true, value: { id } };
}

/** One block per open plan review: what it is, who holds it, where to open it. */
export function renderPlans(output: PlansOutput): readonly string[] {
  if (output.plans.length === 0) return ["no plan waits in plan review"];
  return output.plans.flatMap((plan) => {
    const holder =
      plan.heldUntil === null
        ? plan.state
        : `held by the orchestrator for ${formatDurationMs(Math.max(0, plan.heldUntil - output.now))}`;
    return [
      `${plan.eventId}  v${plan.version}  ${holder}  ${formatDurationMs(output.now - plan.createdAt)}  ${plan.from}  ${plan.title}`,
      `  ${plan.url}`,
    ];
  });
}

export function renderPlanForward(output: PlanForwardOutput): readonly string[] {
  return [`${output.id} ${output.state}: ${output.note}`];
}

const SYNC_VERBS = {
  open: "opened",
  update: "updated",
  reopen: "reopened",
  resolve: "resolved",
  hold: "held the agent of",
} as const;

/** One line per plan the reconcile changed, or would change in a dry run, then one per
 * pending plan it ignored, with the reason. */
export function renderPlansSync(output: PlansSyncOutput): readonly string[] {
  const head = output.dryRun ? "dry run, nothing changed" : "synced";
  const lines = output.rows.map((row) => {
    const verb = output.dryRun
      ? `would have ${SYNC_VERBS[row.action]}`
      : SYNC_VERBS[row.action];
    return `${verb} ${row.eventId ?? "(new event)"}  ${row.planId} v${row.version} (${row.status}) from ${row.terminal}  ${row.title}`;
  });
  const closed = output.dryRun ? "would have closed its event" : "closed its event";
  const ignored = output.ignored.flatMap((row) => [
    `ignored  ${row.planId} v${row.version} from ${row.terminal}: ${row.reason}`,
    ...(row.eventId === null ? [] : [`  ${closed} ${row.eventId}`]),
  ]);
  const problem = output.problem === null ? [] : [`stopped: ${output.problem}`];
  const skipped = output.ignored.length === 0 ? "" : `, ${output.ignored.length} ignored`;
  const summary =
    output.rows.length === 0
      ? `${head}: ${output.terminals} terminals asked, nothing to change${skipped}`
      : `${head}: ${output.terminals} terminals asked, ${output.rows.length} plans${skipped}`;
  return [summary, ...lines, ...ignored, ...problem];
}
