import { Service } from "@/core/base/service.base.ts";
import { OwnershipService, type Owner } from "@/modules/agents/index.ts";
import {
  type AgentRest,
  type Draft,
  EventsService,
  type Raiser,
} from "@/modules/events/index.ts";
import {
  AgentRepository,
  EventLogRepository,
  isFinalEvent,
  isUnanswered,
  type PlanRef,
  type PlanStatus,
  ProjectionsRepository,
  type QueueEvent,
  QueueEventRepository,
} from "@/modules/journal/index.ts";
import {
  HOOK_SIGNALS_LOOKED_AT,
  MS_PER_MINUTE,
  PLAN_DEDUPE_PREFIX,
  PLAN_PRIORITY,
  WAKE_ENTITY_DECISION,
  WAKE_ENTITY_REVIEW,
  WAKE_REASON_DECISION,
  WAKE_REASON_REVIEW,
} from "@/modules/planReview/constants/planReview.constants.ts";
import {
  DECISIONS,
  isDecisionType,
  type PlanLine,
} from "@/modules/planReview/schemas/planLine.schema.ts";
import { PlanFallbackService } from "@/modules/planReview/services/planFallback.service.ts";
import {
  decisionText,
  planBlocks,
  planLine,
  reviewFirstText,
} from "@/modules/planReview/utils/planText.utils.ts";
import { WakesService } from "@/modules/wakes/index.ts";

export type Decided = Exclude<PlanStatus, "pending">;

/** `keep`: the event follows this review already (or a newer one). */
export type SubmitAction = "keep" | "open" | "update" | "reopen";

/** The signals that a hook of the agent's own makes; the rest come from orch. */
const HOOK_KINDS: ReadonlySet<string> = new Set(["prompt", "tool", "stop"]);

const REASONS = {
  approved: "approved in plan review",
  changes_requested: "changes requested in plan review",
  rejected: "rejected in plan review",
} as const satisfies Record<Decided, string>;

/** What one line of the plan event log does to the queue. One `plan_review` event
 * follows one plan across all its versions: a new version updates it, a version sent
 * back for changes is reopened by the next one, and a decision resolves it and wakes the
 * orchestrator. Applying a line twice changes nothing the second time, because the tail
 * can read a line again after a crash. */
export class PlanReviewService extends Service {
  private readonly events = this.makeService(EventsService);
  private readonly rows = this.makeRepository(QueueEventRepository);
  private readonly projections = this.makeRepository(ProjectionsRepository);
  private readonly agents = this.makeRepository(AgentRepository);
  private readonly log = this.makeRepository(EventLogRepository);
  private readonly ownership = this.makeShared(OwnershipService);
  private readonly fallback = this.makeShared(PlanFallbackService);
  private readonly wakes = this.makeService(WakesService);

  apply(line: PlanLine): void {
    if (line.type === "plan.submitted") this.submitted(line);
    else if (isDecisionType(line.type)) this.decided(line, DECISIONS[line.type]);
  }

  /** What a version that waits for review would do to the queue now. `keep` also covers
   * a version older than the one the event follows: a late line or a stale review must
   * never move an event back. */
  submitAction(planId: string, reviewId: string, version: number): SubmitAction {
    const existing = this.rows.latestByDedupeKey(dedupeKeyOf(planId));
    if (existing === null) return "open";
    if (existing.plan?.reviewId === reviewId) return "keep";
    if (existing.plan !== null && existing.plan.version > version) return "keep";
    if (!isFinalEvent(existing)) return "update";
    return existing.plan?.status === "changes_requested" ? "reopen" : "open";
  }

  /** The plan's open event, when the agent that raised it is not in `waiting_person`
   * though the plan still waits for a person. The log's line puts it there when it
   * opens the event; a plan found later by the reconcile needs it done. */
  eventWhoseAgentIsFree(planId: string): QueueEvent | null {
    const event = this.liveEventOf(planId);
    if (event === null || event.agentId === null || !isUnanswered(event)) return null;
    const agent = this.agents.byId(event.agentId);
    return agent === null || agent.state === "waiting_person" ? null : event;
  }

  holdAgent(event: QueueEvent): void {
    this.events.holdAgent(event);
  }

  /** The event of the plan that has not finished, if there is one. */
  liveEventOf(planId: string): QueueEvent | null {
    const event = this.rows.latestByDedupeKey(dedupeKeyOf(planId));
    return event === null || isFinalEvent(event) ? null : event;
  }

  /** The newest version of the plan whose event a person (or the orchestrator) closed
   * without a decision, null if none was. A plan's event that ended with a decision keeps
   * the decided status, so `pending` on a finished event means it was dismissed. Only a
   * newer version opens the plan again. */
  dismissedVersion(planId: string): number | null {
    const latest = this.rows.latestByDedupeKey(dedupeKeyOf(planId));
    if (latest === null || !isFinalEvent(latest)) return null;
    return latest.plan?.status === "pending" ? latest.plan.version : null;
  }

  /** Closes the open event of a plan that no longer waits on anyone, with no decision and
   * no wake: nobody decided anything. The agent it held goes back to where its last hook
   * left it. */
  drop(event: QueueEvent, reason: string): void {
    if (!isUnanswered(event)) return;
    this.events.resolve(event, "plan_review", reason, event.plan, this.restOf(event));
  }

  /** `turn_ended` when the last thing the agent's hooks said was a Stop, else `working`. */
  private restOf(event: QueueEvent): AgentRest {
    if (event.agentId === null) return "working";
    const last = this.log
      .agentSignals(event.agentId, HOOK_SIGNALS_LOOKED_AT)
      .find((signal) => HOOK_KINDS.has(signal.kind));
    return last?.kind === "stop" ? "turn_ended" : "working";
  }

  /** Finishes the plan's open event with the decision on `line`'s version, even when
   * the event still follows an older version: the decision line for that one was never
   * read. An event that follows a newer version is left alone. */
  settle(event: QueueEvent, status: Decided, line: PlanLine): void {
    if (isFinalEvent(event) || (event.plan !== null && event.plan.version > line.version))
      return;
    this.resolve(event, status, refOf(line, status));
  }

  private submitted(line: PlanLine): void {
    const owner =
      line.terminal === undefined ? null : this.ownership.ownerOf(line.terminal);
    if (line.terminal === undefined || owner === null) {
      this.gateways.logger.debug(
        `plan review: plan ${line.planId} v${line.version} is from a terminal orch does not supervise`,
      );
      return;
    }
    if (owner.role === "agent") this.fallback.settle(owner.agentId);
    const existing = this.rows.latestByDedupeKey(dedupeKeyOf(line.planId));
    const action = this.submitAction(line.planId, line.reviewId, line.version);
    if (action === "keep") return;
    if (existing !== null && action === "update") this.update(existing, line, owner);
    else if (existing !== null && action === "reopen") this.reopen(existing, line, owner);
    else this.open(line, owner, line.terminal);
  }

  private open(line: PlanLine, owner: Owner, terminalId: string): void {
    const raiser: Raiser = {
      orchestratorId: owner.orchestratorId,
      agentId: owner.role === "agent" ? owner.agentId : null,
      terminalId,
    };
    const by = this.senderName(owner);
    const draft: Draft = {
      kind: "plan_review",
      priority: PLAN_PRIORITY,
      title: line.title,
      line: planLine(line.version, by),
      blocks: planBlocks(line.version, by, line.url),
      dedupeKey: dedupeKeyOf(line.planId),
      permission: null,
      plan: refOf(line, "pending"),
    };
    const { event, deduped } = this.events.createByPlanReview(raiser, draft);
    if (!deduped) this.holdForOrchestrator(event, owner);
  }

  private update(existing: QueueEvent, line: PlanLine, owner: Owner): void {
    const by = this.senderName(owner);
    const updated = this.events.update(existing, {
      title: line.title,
      line: planLine(line.version, by),
      priority: null,
      blocks: planBlocks(line.version, by, line.url),
      plan: refOf(line, "pending"),
    });
    // Only a plan the orchestrator still holds back needs it to look again.
    if (updated.ok && updated.value.state === "snoozed")
      this.askOrchestrator(updated.value);
  }

  private reopen(existing: QueueEvent, line: PlanLine, owner: Owner): void {
    const by = this.senderName(owner);
    const reopened = this.events.reopen(existing, {
      title: line.title,
      line: planLine(line.version, by),
      blocks: planBlocks(line.version, by, line.url),
      plan: refOf(line, "pending"),
    });
    if (reopened.state === "open") this.holdForOrchestrator(reopened, owner);
  }

  private decided(line: PlanLine, status: Decided): void {
    const existing = this.rows.latestByDedupeKey(dedupeKeyOf(line.planId));
    // A decision on a version the event no longer follows, or on a plan orch never saw.
    if (existing?.plan?.reviewId !== line.reviewId || isFinalEvent(existing)) return;
    this.resolve(existing, status, { ...existing.plan, status });
  }

  private resolve(existing: QueueEvent, status: Decided, ref: PlanRef): void {
    if (existing.agentId !== null) this.fallback.settle(existing.agentId);
    const resolved = this.events.resolve(existing, "plan_review", REASONS[status], {
      ...ref,
      status,
    });
    const source = this.events.sourceOf(resolved);
    this.wakes.raise(
      resolved.orchestratorId,
      `${WAKE_ENTITY_DECISION}:${resolved.id}`,
      resolved.version,
      decisionText(
        source.agent ?? source.orchestrator,
        resolved.title,
        ref.version,
        status,
      ),
      WAKE_REASON_DECISION,
    );
  }

  /** With `review_plans` on for the agent's orchestrator, the plan waits snoozed while
   * the orchestrator reads it; the person is not asked until it forwards the plan or the
   * snooze ends. An orchestrator's own plan has nobody to review it first. */
  private holdForOrchestrator(event: QueueEvent, owner: Owner): void {
    if (owner.role !== "agent" || !this.reviewsFirst(event.orchestratorId)) return;
    const until =
      this.gateways.clock.nowMs() +
      this.config.planReview.orchestratorReviewMin * MS_PER_MINUTE;
    const snoozed = this.events.snooze(event, until);
    if (snoozed.ok) this.askOrchestrator(snoozed.value);
  }

  private askOrchestrator(event: QueueEvent): void {
    if (event.plan === null) return;
    const source = this.events.sourceOf(event);
    this.wakes.raise(
      event.orchestratorId,
      `${WAKE_ENTITY_REVIEW}:${event.id}`,
      event.version,
      reviewFirstText(
        source.agent ?? source.orchestrator,
        event.title,
        event.plan.version,
        event.id,
        event.plan.reviewId,
        this.config.planReview.orchestratorReviewMin,
        this.config.person.name,
      ),
      WAKE_REASON_REVIEW,
    );
  }

  private reviewsFirst(orchestratorId: string): boolean {
    const name = this.projections.orchestratorById(orchestratorId)?.name;
    return name !== undefined && this.config.orchestrators.reviewPlans[name] === true;
  }

  private senderName(owner: Owner): string {
    const orchestrator =
      this.projections.orchestratorById(owner.orchestratorId)?.name ??
      owner.orchestratorId;
    if (owner.role !== "agent") return orchestrator;
    const agent = this.agents.byId(owner.agentId)?.name ?? owner.agentId;
    return `${orchestrator} / ${agent}`;
  }
}

function dedupeKeyOf(planId: string): string {
  return `${PLAN_DEDUPE_PREFIX}${planId}`;
}

/** The reference an event keeps to the version it follows. */
export function refOf(line: PlanLine, status: PlanStatus): PlanRef {
  return {
    reviewId: line.reviewId,
    planId: line.planId,
    projectKey: line.projectKey,
    version: line.version,
    url: line.url,
    status,
  };
}
