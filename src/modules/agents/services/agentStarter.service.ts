import { Service } from "@/core/base/service.base.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { parentDir, tryAbsPath } from "@/core/utils/paths.utils.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import { LABEL_AGENT, LABEL_OWNER } from "@/modules/agents/constants/agents.constants.ts";
import { OwnershipService } from "@/modules/agents/services/ownership.service.ts";
import { SessionLauncherService } from "@/modules/agents/services/sessionLauncher.service.ts";
import {
  type Agent,
  AgentRepository,
  type AgentSpawn,
  AppendService,
  type Launch,
  ProjectionsRepository,
} from "@/modules/journal/index.ts";

/** Starts a spawned agent's Claude session in its worktree: new, with the first
 * message pointing to its brief, or resumed with every flag it had. The agent waits in
 * `spawning` until its SessionStart. One instance per daemon (`makeShared`), so one
 * agent never starts twice at once. */
export class AgentStarterService extends Service {
  private readonly starting = new Set<string>();
  private readonly launcher = this.makeService(SessionLauncherService);
  private readonly appender = this.makeService(AppendService);
  private readonly agents = this.makeRepository(AgentRepository);
  private readonly projections = this.makeRepository(ProjectionsRepository);
  private readonly ownership = this.makeShared(OwnershipService);

  async start(agent: Agent): Promise<Result<Agent, string>> {
    if (this.starting.has(agent.id))
      return err(`agent ${agent.name} is starting already`);
    this.starting.add(agent.id);
    try {
      return await this.startOnce(agent);
    } finally {
      this.starting.delete(agent.id);
    }
  }

  private async startOnce(agent: Agent): Promise<Result<Agent, string>> {
    const spawn = agent.spawn;
    if (spawn === null)
      return err(`agent ${agent.name} was adopted, not spawned by orch`);
    const launch = agent.start?.launch ?? this.firstLaunch(spawn);
    const sessionId = agent.sessionId ?? this.gateways.random.uuid();
    const session = await this.launcher.modeFor(launch.cwd, sessionId);
    const managed = this.projections.orchestratorById(agent.orchestratorId)?.managed;
    await this.launcher.retire(
      { terminalId: agent.terminalId, label: LABEL_AGENT, id: agent.id },
      agent.start?.spaceId ?? null,
    );
    const started = await this.launcher.start({
      spaceName: agent.name,
      launch,
      session,
      task:
        session.kind === "new"
          ? `Your brief: ${spawn.briefPath}. Read it, then start.`
          : `orch resumed this session after its terminal was lost. Carry on with your brief: ${spawn.briefPath}.`,
      labels: { [LABEL_OWNER]: agent.orchestratorId, [LABEL_AGENT]: agent.id },
      trustRoots: managed == null ? [] : [managed.workspace, managed.home],
    });
    if (!started.ok) return started;
    this.appender.append(
      {
        type: "AgentStarted",
        agentId: agent.id,
        terminalId: started.value.terminalId,
        spaceId: started.value.spaceId,
        sessionId,
        launch,
        argv: [...started.value.argv],
      },
      `daemon:${session.kind === "new" ? "spawn" : "resume"}`,
    );
    this.ownership.invalidate();
    return ok(this.agents.byId(agent.id) ?? agent);
  }

  /** An agent reads its brief, which sits outside its worktree, so the brief folder is
   * one of its directories. */
  private firstLaunch(spawn: AgentSpawn): Launch {
    const briefPath = tryAbsPath(spawn.briefPath);
    const briefs = briefPath === null ? [] : ["--add-dir", parentDir(briefPath)];
    return {
      command: [this.config.orchestrators.claude],
      flags: [...briefs, ...this.config.agents.extraArgs],
      cwd: spawn.worktree,
      env: {},
    };
  }
}
