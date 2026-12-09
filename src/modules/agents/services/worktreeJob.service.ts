import { Service } from "@/core/base/service.base.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { tryAbsPath } from "@/core/utils/paths.utils.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import {
  MS_PER_MINUTE,
  WORKTREE_POLL_MS,
  WORKTREE_TAIL_LINES,
} from "@/modules/agents/constants/agents.constants.ts";
import { AgentsService } from "@/modules/agents/services/agents.service.ts";
import { AgentStarterService } from "@/modules/agents/services/agentStarter.service.ts";
import {
  outputTail,
  renderCommand,
} from "@/modules/agents/utils/commandTemplate.utils.ts";
import { repoConfigFor, repoValues } from "@/modules/agents/utils/repoConfig.utils.ts";
import {
  type Agent,
  AgentRepository,
  type AgentSpawn,
  WorktreeJobPayloadSchema,
} from "@/modules/journal/index.ts";
import type {
  ChannelHandler,
  ChannelOutcome,
  OutboxRow,
} from "@/modules/outbox/index.ts";

const SOURCE = "daemon:worktree";

/** The `worktree_job` outbox channel: makes a spawned agent's worktree with its repo's
 * command, then starts its session there. A job takes minutes, and the dispatcher
 * awaits each channel in turn, so a job runs in the background and its row is asked
 * about again every second; at most `agents.worktree_parallel` run at once. A failure
 * makes the agent lost, which wakes its orchestrator with the end of the output. */
export class WorktreeJobService extends Service implements ChannelHandler {
  private readonly agents = this.makeRepository(AgentRepository);
  private readonly agentsService = this.makeService(AgentsService);
  private readonly starter = this.makeShared(AgentStarterService);
  private readonly running = new Map<string, Promise<void>>();
  private readonly outcomes = new Map<string, ChannelOutcome>();

  async deliver(rows: readonly OutboxRow[]): Promise<ChannelOutcome> {
    const row = rows[0];
    if (row === undefined) return { kind: "drop", reason: "no row" };
    const outcome = this.outcomes.get(row.id);
    if (outcome !== undefined) {
      this.outcomes.delete(row.id);
      return outcome;
    }
    const later: ChannelOutcome = {
      kind: "defer",
      untilMs: this.gateways.clock.nowMs() + WORKTREE_POLL_MS,
    };
    if (this.running.has(row.id)) return later;
    if (this.running.size >= this.config.agents.worktreeParallel) return later;
    const payload = WorktreeJobPayloadSchema.safeParse(row.payload);
    if (!payload.success) return { kind: "drop", reason: "not a worktree job" };
    const job = this.guarded(payload.data.agentId)
      .then((done) => void this.outcomes.set(row.id, done))
      .finally(() => this.running.delete(row.id));
    this.running.set(row.id, job);
    return later;
  }

  /** Resolves when every job running now has ended. */
  async settled(): Promise<void> {
    await Promise.all(this.running.values());
  }

  private async guarded(agentId: string): Promise<ChannelOutcome> {
    try {
      return await this.run(agentId);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      return { kind: "fail", error: reason };
    }
  }

  private async run(agentId: string): Promise<ChannelOutcome> {
    const agent = this.waiting(agentId);
    const spawn = agent?.spawn ?? null;
    if (agent === null || spawn === null) {
      return { kind: "drop", reason: "nothing waits for it" };
    }
    const made = await this.makeWorktree(agent, spawn);
    if (!made.ok) return this.lose(agentId, `worktree job failed: ${made.error}`);
    const ready = this.waiting(agentId);
    if (ready === null) return { kind: "drop", reason: "the agent stopped waiting" };
    const started = await this.starter.start(ready);
    if (!started.ok)
      return this.lose(agentId, `its session did not start: ${started.error}`);
    return { kind: "sent" };
  }

  /** The agent, if it still waits for its worktree. */
  private waiting(agentId: string): Agent | null {
    const agent = this.agents.byId(agentId);
    const waits = agent?.state === "spawning" && agent.terminalId === "";
    return waits ? agent : null;
  }

  private lose(agentId: string, reason: string): ChannelOutcome {
    const agent = this.agents.byId(agentId);
    if (agent !== null)
      this.agentsService.observe(agent, { kind: "lost", reason }, SOURCE);
    return { kind: "fail", error: reason };
  }

  private async makeWorktree(
    agent: Agent,
    spawn: AgentSpawn,
  ): Promise<Result<void, string>> {
    const { fs, proc, logger, env } = this.gateways;
    const repo = tryAbsPath(spawn.repo);
    const folder = tryAbsPath(spawn.worktree);
    if (repo === null || folder === null)
      return err("the repo or worktree path is not absolute");
    if (await fs.exists(folder)) {
      logger.info(`worktree ${folder} exists already; ${agent.name} starts there`);
      return ok(undefined);
    }
    const settings = repoConfigFor(this.config.repos, repo, env.home());
    const values = {
      ...repoValues(repo, agent.name, spawn.branch, spawn.base, spawn.services),
      folder,
    };
    const command = renderCommand(settings.worktree, values);
    if (!command.ok) return command;
    const [bin = "", ...args] = command.value;
    logger.info(`worktree for ${agent.name}: ${command.value.join(" ")} (in ${repo})`);
    let result;
    try {
      result = await proc.run(bin, args, {
        cwd: repo,
        timeoutMs: this.config.agents.worktreeTimeoutMin * MS_PER_MINUTE,
      });
    } catch (error) {
      return err(error instanceof Error ? error.message : String(error));
    }
    if (result.exitCode !== 0) {
      const tail = outputTail(result.stdout, result.stderr, WORKTREE_TAIL_LINES);
      return err(`exit ${result.exitCode}: ${tail}`);
    }
    if (!(await fs.exists(folder))) return err(`it ended but ${folder} does not exist`);
    return ok(undefined);
  }
}
