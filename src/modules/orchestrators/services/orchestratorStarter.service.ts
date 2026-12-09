import { Service } from "@/core/base/service.base.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import { LABEL_ORCHESTRATOR } from "@/modules/agents/constants/agents.constants.ts";
import { OwnershipService, SessionLauncherService } from "@/modules/agents/index.ts";
import { EventsService } from "@/modules/events/index.ts";
import {
  AppendService,
  type Orchestrator,
  ProjectionsRepository,
} from "@/modules/journal/index.ts";
import { START_FAILURES_BEFORE_FYI } from "@/modules/orchestrators/constants/orchestrators.constants.ts";

const FYI_PRIORITY = 3;

/** Starts an orchestrator orch created: in a new space, with its cwd in the workspace
 * and its stored flags. The first start is new; every later one resumes the same
 * session, so its conversation is back. One instance per daemon (`makeShared`): `orch
 * new` and the supervisor both start orchestrators, and one never starts twice at
 * once. */
export class OrchestratorStarterService extends Service {
  private readonly starting = new Set<string>();
  private readonly launcher = this.makeService(SessionLauncherService);
  private readonly appender = this.makeService(AppendService);
  private readonly projections = this.makeRepository(ProjectionsRepository);
  private readonly events = this.makeService(EventsService);
  private readonly ownership = this.makeShared(OwnershipService);

  isStarting(orchestratorId: string): boolean {
    return this.starting.has(orchestratorId);
  }

  async start(orchestrator: Orchestrator): Promise<Result<Orchestrator, string>> {
    if (this.starting.has(orchestrator.id)) {
      return err(`${orchestrator.name} is being started already`);
    }
    this.starting.add(orchestrator.id);
    try {
      const started = await this.startOnce(orchestrator);
      if (!started.ok) this.recordFailure(orchestrator, started.error);
      return started;
    } finally {
      this.starting.delete(orchestrator.id);
    }
  }

  /** A start that fails stays on the board as `failed`, with the reason, until one works. */
  private recordFailure(orchestrator: Orchestrator, error: string): void {
    const now = this.projections.orchestratorById(orchestrator.id);
    if (now === null || now.archivedAt !== null) return;
    const failures = (now.startFailure?.failures ?? 0) + 1;
    this.appender.append(
      {
        type: "OrchestratorStartFailed",
        orchestratorId: orchestrator.id,
        error,
        failures,
      },
      "daemon:start_failed",
    );
    if (failures === START_FAILURES_BEFORE_FYI) this.tellActivity(orchestrator, error);
  }

  /** One `fyi` in Activity, when the third start in a row fails: the supervisor retries
   * in silence otherwise. */
  private tellActivity(orchestrator: Orchestrator, error: string): void {
    const title = `${orchestrator.name} did not start ${START_FAILURES_BEFORE_FYI} times in a row`;
    this.events.create(
      { orchestratorId: orchestrator.id, agentId: null, terminalId: "" },
      {
        kind: "fyi",
        priority: FYI_PRIORITY,
        title,
        line: title,
        blocks: [
          { type: "text", text: `${error}. orch keeps trying, at most every 5 minutes.` },
        ],
        dedupeKey: null,
        permission: null,
      },
    );
  }

  private async startOnce(
    orchestrator: Orchestrator,
  ): Promise<Result<Orchestrator, string>> {
    const managed = orchestrator.managed;
    if (managed === null) return err(`orch did not create ${orchestrator.name}`);
    if (orchestrator.archivedAt !== null) return err(`${orchestrator.name} is archived`);
    await this.launcher.retire(
      {
        terminalId: orchestrator.terminalId ?? "",
        label: LABEL_ORCHESTRATOR,
        id: orchestrator.id,
      },
      managed.spaceId,
    );
    const session = await this.launcher.modeFor(managed.launch.cwd, managed.sessionId);
    const started = await this.launcher.start({
      spaceName: `orch:${orchestrator.name}`,
      launch: managed.launch,
      session,
      task:
        session.kind === "new"
          ? `You are orch orchestrator "${orchestrator.name}". Your home is ${managed.home}; its CLAUDE.md says how you work. Call orch_status, then wait for ${this.config.person.name}.`
          : "orch restarted this session after its terminal was lost. Read notes/ and todo.md in your home, call orch_status, then carry on.",
      labels: { [LABEL_ORCHESTRATOR]: orchestrator.id },
      trustRoots: [...new Set([managed.workspace, managed.home, ...managed.scope])],
    });
    if (!started.ok) return started;
    this.appender.append(
      {
        type: "OrchestratorStarted",
        orchestratorId: orchestrator.id,
        terminalId: started.value.terminalId,
        spaceId: started.value.spaceId,
        argv: [...started.value.argv],
      },
      `daemon:${session.kind === "new" ? "start" : "restart"}`,
    );
    this.ownership.invalidate();
    return ok(this.projections.orchestratorById(orchestrator.id) ?? orchestrator);
  }
}
