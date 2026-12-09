import { Service } from "@/core/base/service.base.ts";
import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import { expandHome, tryAbsPath } from "@/core/utils/paths.utils.ts";
import type { PlanReviewRecord } from "@/gateways/planReviewApi/planReviewApi.typedefs.ts";
import { OwnershipService, type Owner } from "@/modules/agents/index.ts";
import { isPlanReviewTool } from "@/modules/gates/index.ts";
import {
  AgentRepository,
  isUnanswered,
  ProjectionsRepository,
} from "@/modules/journal/index.ts";
import {
  LOG_TITLE_CHARS,
  MS_PER_HOUR,
  MS_PER_SECOND,
  TRANSCRIPT_TAIL_BYTES,
} from "@/modules/planReview/constants/planReview.constants.ts";
import type { PlanLine } from "@/modules/planReview/schemas/planLine.schema.ts";
import type {
  PlansSyncAction,
  PlansSyncIgnored,
  PlansSyncOutput,
  PlansSyncRow,
} from "@/modules/planReview/schemas/plansSync.schema.ts";
import { PlanReviewService } from "@/modules/planReview/services/planReview.service.ts";
import {
  decisionOf,
  newestPerPlan,
  newestSubmission,
  planIdOf,
  titleOf,
} from "@/modules/planReview/utils/planReconcile.utils.ts";
import { transcriptActivity } from "@/modules/planReview/utils/planTranscript.utils.ts";

/** What one pass works with: the server, every terminal's reviews, what it has seen,
 * and what it reports. */
type Pass = {
  readonly serverFile: AbsPath;
  readonly dryRun: boolean;
  readonly listed: ReadonlyMap<string, readonly PlanReviewRecord[]>;
  readonly seen: Set<string>;
  readonly rows: PlansSyncRow[];
  readonly ignored: PlansSyncIgnored[];
};

/** Makes the queue agree with agent-plan-review's own list of reviews. The log only
 * tells of what happens while orch reads it; a plan sent before the log existed, or
 * while orch was down, would never show. So at boot, and every `plan_review.reconcile_s`,
 * every terminal orch owns is asked for its reviews. Of each plan only the newest
 * version counts (older ones that were replaced still say `pending`), and a decided one
 * closes the event.
 *
 * A plan that still says `pending` is often abandoned: the agent went on and nobody will
 * review it. So it waits on the person only when it is the newest plan its terminal sent, and
 * the agent has not moved on since (no prompt in its transcript after the plan, and its
 * last tool call is a plan review one). Then it gets its one event and holds its agent
 * in `waiting_person`. Any other pending plan is ignored; an event that is open for it
 * is closed and its agent let go. Everything goes through `PlanReviewService`, the same
 * code the log uses, so a plan seen by both is still one event, and a second run changes
 * nothing. The log itself still opens an event at once: this is only the backfill. */
export class PlanReconcileService extends Service {
  readonly name = "plan-reconcile";
  private readonly reviews = this.makeService(PlanReviewService);
  private readonly ownership = this.makeShared(OwnershipService);
  private readonly agents = this.makeRepository(AgentRepository);
  private readonly projections = this.makeRepository(ProjectionsRepository);
  private ranAt: number | null = null;

  nextDueAt(): number | null {
    const now = this.gateways.clock.nowMs();
    return this.ranAt === null
      ? now
      : this.ranAt + this.config.planReview.reconcileS * MS_PER_SECOND;
  }

  async tick(): Promise<void> {
    const now = this.gateways.clock.nowMs();
    if (this.ranAt !== null && now < (this.nextDueAt() ?? now)) return;
    this.ranAt = now;
    const outcome = await this.run(false);
    if (outcome.problem !== null) {
      // The server being off is the normal state of a machine without plan review.
      this.gateways.logger.debug(`plan review: reconcile skipped: ${outcome.problem}`);
    } else if (outcome.rows.length > 0 || outcome.ignored.some((row) => row.eventId)) {
      const done = [
        ...outcome.rows.map((row) => `${row.action} ${row.planId} v${row.version}`),
        ...outcome.ignored
          .filter((row) => row.eventId !== null)
          .map((row) => `dropped ${row.planId} v${row.version}`),
      ].join(", ");
      this.gateways.logger.info(`plan review: reconcile: ${done}`);
    }
  }

  /** One pass over every terminal. With `dryRun` it reads the same and changes nothing. */
  async run(dryRun: boolean): Promise<PlansSyncOutput> {
    const serverFile = this.serverFile();
    const terminals = this.terminals();
    if (serverFile === null) {
      return {
        dryRun,
        terminals: 0,
        rows: [],
        ignored: [],
        problem: `plan_review.server_file "${this.config.planReview.serverFile}" is not an absolute path`,
      };
    }
    const listed = await this.listAll(serverFile, terminals, new Map());
    if (!listed.ok) {
      return {
        dryRun,
        terminals: terminals.length,
        rows: [],
        ignored: [],
        problem: listed.problem,
      };
    }
    const pass: Pass = {
      serverFile,
      dryRun,
      listed: listed.value,
      seen: new Set<string>(),
      rows: [],
      ignored: [],
    };
    const problem = await this.eachTerminal(pass, terminals);
    return {
      dryRun,
      terminals: terminals.length,
      rows: pass.rows,
      ignored: pass.ignored,
      problem,
    };
  }

  /** The reviews of every terminal first, so that "the newest plan of its terminal" is
   * known for any plan, whichever terminal's list it is found in. Stops at the first
   * call the server does not answer, before anything has changed. */
  private async listAll(
    serverFile: AbsPath,
    terminals: readonly string[],
    got: Map<string, readonly PlanReviewRecord[]>,
  ): Promise<
    | {
        readonly ok: true;
        readonly value: ReadonlyMap<string, readonly PlanReviewRecord[]>;
      }
    | { readonly ok: false; readonly problem: string }
  > {
    const [terminal, ...rest] = terminals;
    if (terminal === undefined) return { ok: true, value: got };
    const listed = await this.gateways.planReviewApi.reviews(serverFile, { terminal });
    if (!listed.ok) return { ok: false, problem: listed.error.message };
    got.set(terminal, listed.value);
    return this.listAll(serverFile, rest, got);
  }

  /** One terminal after the other, so the queue changes in a fixed order; the pass
   * stops at the first call the server does not answer. Returns that problem. */
  private async eachTerminal(
    pass: Pass,
    terminals: readonly string[],
  ): Promise<string | null> {
    const [terminal, ...rest] = terminals;
    if (terminal === undefined) return null;
    const problem = await this.eachPlan(
      pass,
      newestPerPlan(pass.listed.get(terminal) ?? []),
    );
    return problem ?? this.eachTerminal(pass, rest);
  }

  private async eachPlan(
    pass: Pass,
    plans: readonly PlanReviewRecord[],
  ): Promise<string | null> {
    const [newest, ...rest] = plans;
    if (newest === undefined) return null;
    const planId = planIdOf(newest.projectKey);
    if (!pass.seen.has(planId)) {
      pass.seen.add(planId);
      const current = await this.newestOfPlan(pass.serverFile, newest);
      if (!current.ok) return current.problem;
      await this.plan(pass, current.review);
    }
    return this.eachPlan(pass, rest);
  }

  /** A plan that waits may have a newer version from another terminal (an agent that
   * joined it), which this terminal's own list does not show. */
  private async newestOfPlan(
    serverFile: AbsPath,
    newest: PlanReviewRecord,
  ): Promise<
    | { readonly ok: true; readonly review: PlanReviewRecord }
    | { readonly ok: false; readonly problem: string }
  > {
    if (newest.status !== "pending") return { ok: true, review: newest };
    const whole = await this.gateways.planReviewApi.reviews(serverFile, {
      project: newest.projectKey,
    });
    if (!whole.ok) return { ok: false, problem: whole.error.message };
    return { ok: true, review: newestPerPlan(whole.value)[0] ?? newest };
  }

  private async plan(pass: Pass, review: PlanReviewRecord): Promise<void> {
    if (review.terminal === null) return;
    const owner = this.ownership.ownerOf(review.terminal);
    if (owner === null) return;
    const planId = planIdOf(review.projectKey);
    if (review.status === "pending") {
      const reason = await this.whyIgnored(pass, review, owner, planId);
      if (reason !== null) {
        this.ignore(pass, review, planId, reason);
        return;
      }
    }
    const line = await this.lineOf(pass.serverFile, review, planId);
    const row =
      review.status === "pending"
        ? this.pending(line, pass.dryRun)
        : this.decided(line, review, pass.dryRun);
    if (row !== null) pass.rows.push(row);
  }

  /** Why a plan that still says `pending` is not followed, or null when it waits on
   * The person: it is the newest its terminal sent, nobody closed it by hand, and its agent
   * has not moved on. */
  private async whyIgnored(
    pass: Pass,
    review: PlanReviewRecord,
    owner: Owner,
    planId: string,
  ): Promise<string | null> {
    const later = this.laterPlan(pass, review, planId);
    if (later !== null) return later;
    const dismissed = this.reviews.dismissedVersion(planId);
    if (dismissed !== null && dismissed >= review.version) {
      return `its event was closed by hand at v${dismissed}; only a new version opens it again`;
    }
    return this.movedOn(owner, review);
  }

  /** The plan its terminal sent after this one, if there is one. */
  private laterPlan(pass: Pass, review: PlanReviewRecord, planId: string): string | null {
    const newest = newestSubmission(pass.listed.get(review.terminal ?? "") ?? []);
    if (newest === null || planIdOf(newest.projectKey) === planId) return null;
    return `not the newest plan of ${review.terminal}: ${planIdOf(newest.projectKey)} v${newest.version} was sent later (${isoOf(newest.createdAt)})`;
  }

  /** Whether the agent went on after the plan: from its transcript, and when that cannot
   * be read, only from the age of the plan. */
  private async movedOn(owner: Owner, review: PlanReviewRecord): Promise<string | null> {
    const agent = owner.role === "agent" ? this.agents.byId(owner.agentId) : null;
    const path =
      agent?.transcriptPath === null || agent === null
        ? null
        : tryAbsPath(agent.transcriptPath);
    if (path === null) return this.tooOld(review, "no transcript is known for it");
    const tail = await this.gateways.claudeFiles.readTranscriptTail(
      path,
      TRANSCRIPT_TAIL_BYTES,
    );
    if (!tail.ok) {
      return this.tooOld(review, `its transcript cannot be read (${tail.error.message})`);
    }
    const activity = transcriptActivity(tail.value, review.createdAt, review.reviewId);
    // A check that still runs, usually as a background task, is the agent waiting.
    if (activity.checkRunning) return null;
    if (activity.promptAt !== null) {
      return `the agent moved on: a prompt came at ${isoOf(activity.promptAt)}, after the plan was sent (${isoOf(review.createdAt)}), and no plan_review_check of it is still running`;
    }
    if (activity.lastTool === null) {
      return this.tooOld(review, "its transcript holds no tool call");
    }
    return isPlanReviewTool(activity.lastTool)
      ? null
      : `the agent moved on: its last tool call is ${activity.lastTool}, not a plan review call, and no plan_review_check of it is still running`;
  }

  /** The fallback when the transcript says nothing: a plan older than
   * `plan_review.backfill_max_age_h` is ignored. */
  private tooOld(review: PlanReviewRecord, why: string): string | null {
    const hours = this.config.planReview.backfillMaxAgeH;
    const age = this.gateways.clock.nowMs() - review.createdAt;
    return age > hours * MS_PER_HOUR
      ? `${why}, and it was sent ${isoOf(review.createdAt)}, more than plan_review.backfill_max_age_h (${hours} h) ago`
      : null;
  }

  /** Reports a plan it does not follow. An event that is open for it is closed (a dry
   * run only names it), which lets its agent go. */
  private ignore(pass: Pass, review: PlanReviewRecord, planId: string, reason: string) {
    const event = this.reviews.liveEventOf(planId);
    const open = event !== null && isUnanswered(event) ? event : null;
    if (open !== null && !pass.dryRun) {
      this.reviews.drop(open, `ignored by the plan reconcile: ${reason}`);
    }
    pass.ignored.push({
      terminal: review.terminal ?? "",
      planId,
      version: review.version,
      reviewId: review.reviewId,
      reason,
      eventId: open?.id ?? null,
    });
  }

  private pending(line: PlanLine, dryRun: boolean): PlansSyncRow | null {
    const action = this.reviews.submitAction(line.planId, line.reviewId, line.version);
    if (action !== "keep" && !dryRun) this.reviews.apply(line);
    const held = this.reviews.eventWhoseAgentIsFree(line.planId);
    if (held !== null && !dryRun) this.reviews.holdAgent(held);
    if (action !== "keep") return this.row(line, "pending", action);
    return held === null ? null : this.row(line, "pending", "hold");
  }

  private decided(
    line: PlanLine,
    review: PlanReviewRecord,
    dryRun: boolean,
  ): PlansSyncRow | null {
    const event = this.reviews.liveEventOf(line.planId);
    if (event === null || (event.plan !== null && event.plan.version > line.version)) {
      return null;
    }
    const status = decisionOf(review);
    if (!dryRun) this.reviews.settle(event, status, line);
    return { ...this.row(line, review.status, "resolve"), eventId: event.id };
  }

  private row(line: PlanLine, status: PlansSyncRow["status"], action: PlansSyncAction) {
    const event = this.reviews.liveEventOf(line.planId);
    return {
      terminal: line.terminal ?? "",
      planId: line.planId,
      version: line.version,
      reviewId: line.reviewId,
      title: line.title,
      status,
      action,
      eventId: event?.id ?? null,
    };
  }

  /** The review as the log would have announced it. The title is read from the server
   * only when it is going to be used. */
  private async lineOf(
    serverFile: AbsPath,
    review: PlanReviewRecord,
    planId: string,
  ): Promise<PlanLine> {
    const needsTitle =
      review.status === "pending" &&
      this.reviews.submitAction(planId, review.reviewId, review.version) !== "keep";
    const text = needsTitle
      ? await this.gateways.planReviewApi.versionText(
          serverFile,
          review.projectKey,
          review.version,
        )
      : null;
    return {
      type: review.status === "pending" ? "plan.submitted" : `plan.${decisionOf(review)}`,
      reviewId: review.reviewId,
      planId,
      projectKey: review.projectKey,
      version: review.version,
      terminal: review.terminal ?? undefined,
      cwd: review.cwd,
      title: titleOf(text?.ok === true ? text.value : null, review.projectKey).slice(
        0,
        LOG_TITLE_CHARS,
      ),
      ts: review.createdAt,
      url: review.url,
    };
  }

  /** Every terminal orch owns: its orchestrators' and its live agents'. */
  private terminals(): readonly string[] {
    const ids = [
      ...this.projections.orchestrators().flatMap((o) => o.terminalId ?? []),
      ...this.agents.live().map((agent) => agent.terminalId),
    ];
    return [...new Set(ids)];
  }

  private serverFile(): AbsPath | null {
    const home = this.gateways.env.home();
    return tryAbsPath(expandHome(this.config.planReview.serverFile, home));
  }
}

function isoOf(ms: number): string {
  return new Date(ms).toISOString();
}
