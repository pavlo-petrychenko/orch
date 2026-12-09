import { Service } from "@/core/base/service.base.ts";
import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import { expandHome, tryAbsPath } from "@/core/utils/paths.utils.ts";
import { AgentsService } from "@/modules/agents/index.ts";
import {
  AgentRepository,
  QueueEventRepository,
  type Agent,
} from "@/modules/journal/index.ts";
import { MS_PER_SECOND } from "@/modules/planReview/constants/planReview.constants.ts";
import { PlanCursorRepository } from "@/modules/planReview/repositories/planCursor.repository.ts";
import { PlanLineSchema } from "@/modules/planReview/schemas/planLine.schema.ts";
import { PlanFallbackService } from "@/modules/planReview/services/planFallback.service.ts";
import { PlanReviewService } from "@/modules/planReview/services/planReview.service.ts";

/** What stands in for the file's identity while the file does not exist: a file that
 * appears next is a new one, read from its first byte. */
const NO_FILE = "none";
const PLAN_REVIEW_SUBMIT = "plan_review_submit";

/** One poll reads at most this many chunks, so a huge log cannot hold the loop. */
const MAX_PASSES = 50;

/** Follows agent-plan-review's `events.jsonl` and feeds each new line to
 * `PlanReviewService`. The offset after the last line handled is kept in the database,
 * so a restart goes on where it stopped. It reads when the file's folder changes and at
 * least every `plan_review.poll_s`. The first time it sees the file it starts at the
 * end: plans from before orch ran are not the person's to review again. A file that is
 * shorter than the offset or has another identity (a truncation, a rotation) is read
 * from the start. A truncation that grows past the old offset before the next read goes
 * unseen. A line that is not one of ours is skipped.
 *
 * It also holds the fallback for a plan no line announced: see `PlanFallbackService`. */
export class PlanTailService extends Service {
  readonly name = "plan-tail";
  private readonly cursors = this.makeRepository(PlanCursorRepository);
  private readonly reviews = this.makeService(PlanReviewService);
  private readonly fallback = this.makeShared(PlanFallbackService);
  private readonly agentsService = this.makeService(AgentsService);
  private readonly agents = this.makeRepository(AgentRepository);
  private readonly events = this.makeRepository(QueueEventRepository);
  private stopWatching: () => void = () => undefined;
  private changed = false;
  private polledAt: number | null = null;

  /** Starts watching the log's folder; `nudge` ends the loop's sleep early. */
  start(nudge: () => void): void {
    const path = this.logPath();
    if (path === null) return;
    this.stopWatching = this.gateways.planEventLog.watch(path, () => {
      this.changed = true;
      nudge();
    });
  }

  stop(): void {
    this.stopWatching();
    this.stopWatching = () => undefined;
  }

  nextDueAt(): number | null {
    const now = this.gateways.clock.nowMs();
    const poll =
      this.changed || this.polledAt === null
        ? now
        : this.polledAt + this.config.planReview.pollS * MS_PER_SECOND;
    return Math.min(poll, this.fallback.nextDueAt() ?? poll);
  }

  async tick(): Promise<void> {
    const now = this.gateways.clock.nowMs();
    if (this.changed || this.polledAt === null || now >= this.nextPollAt()) {
      this.changed = false;
      this.polledAt = now;
      await this.poll();
    }
    this.fireFallbacks(now);
  }

  /** Reads and applies everything new in the log, whole lines only. */
  async poll(): Promise<void> {
    const path = this.logPath();
    if (path !== null) await this.drain(path, MAX_PASSES);
  }

  /** A read returns at most one chunk: go on while a chunk was used up. */
  private async drain(path: AbsPath, passesLeft: number): Promise<void> {
    if (passesLeft > 0 && (await this.readOnce(path))) {
      await this.drain(path, passesLeft - 1);
    }
  }

  private nextPollAt(): number {
    return (this.polledAt ?? 0) + this.config.planReview.pollS * MS_PER_SECOND;
  }

  /** True when more of the file may be waiting. */
  private async readOnce(path: AbsPath): Promise<boolean> {
    const cursor = this.cursors.get(path);
    const read = await this.gateways.planEventLog.read(path, cursor?.offset ?? 0);
    if (!read.ok) {
      this.gateways.logger.warn(
        `plan review: cannot read ${path}: ${read.error.message}`,
      );
      return false;
    }
    const chunk = read.value;
    if (chunk === null) {
      if (cursor?.fileId !== NO_FILE)
        this.cursors.set(path, { fileId: NO_FILE, offset: 0 });
      return false;
    }
    if (cursor === null) {
      this.cursors.set(path, { fileId: chunk.fileId, offset: chunk.size });
      return false;
    }
    if (cursor.fileId !== chunk.fileId || chunk.size < cursor.offset) {
      if (cursor.fileId !== NO_FILE) {
        this.gateways.logger.info(
          `plan review: ${path} was replaced or truncated; reading it from the start`,
        );
      }
      this.cursors.set(path, { fileId: chunk.fileId, offset: 0 });
      return true;
    }
    return this.consume(path, cursor.fileId, cursor.offset, chunk.text, chunk.size);
  }

  private consume(
    path: AbsPath,
    fileId: string,
    from: number,
    text: string,
    size: number,
  ): boolean {
    const whole = text.slice(0, text.lastIndexOf("\n") + 1);
    const lines = whole.split("\n").slice(0, -1);
    let offset = from;
    for (const raw of lines) {
      this.applyLine(raw);
      offset += Buffer.byteLength(raw) + 1;
      // After each line, so a crash replays at most the line it was in.
      this.cursors.set(path, { fileId, offset });
    }
    return lines.length > 0 && offset < size;
  }

  private applyLine(raw: string): void {
    if (raw.trim() === "") return;
    try {
      const parsed = PlanLineSchema.safeParse(JSON.parse(raw));
      if (parsed.success) this.reviews.apply(parsed.data);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.gateways.logger.warn(`plan review: skipped a line: ${reason}`);
    }
  }

  /** Agents that called the submit tool and whose plan no line announced in time. */
  private fireFallbacks(now: number): void {
    for (const agentId of this.fallback.takeDue(now)) {
      const agent = this.agents.byId(agentId);
      if (agent === null || agent.state !== "working" || this.holdsPlan(agent)) continue;
      this.agentsService.observe(
        agent,
        { kind: "planReview", toolName: PLAN_REVIEW_SUBMIT },
        "daemon:plan-fallback",
      );
    }
  }

  private holdsPlan(agent: Agent): boolean {
    return this.events
      .liveOfAgent(agent.id)
      .some((event) => event.kind === "plan_review");
  }

  private logPath(): AbsPath | null {
    const home = this.gateways.env.home();
    const path = tryAbsPath(expandHome(this.config.planReview.eventsFile, home));
    if (path === null) {
      this.gateways.logger.warn(
        `plan review: plan_review.events_file "${this.config.planReview.eventsFile}" is not an absolute path`,
      );
    }
    return path;
  }
}
