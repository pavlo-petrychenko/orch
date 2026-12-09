import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { isWithin, joinAbs, resolveUserPath } from "@/core/utils/paths.utils.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import type { SpawnInput, SpawnOutput } from "@/modules/agents/schemas/spawn.schema.ts";
import { LookupService } from "@/modules/agents/services/lookup.service.ts";
import { fillTemplate } from "@/modules/agents/utils/commandTemplate.utils.ts";
import { newId } from "@/modules/agents/utils/ids.utils.ts";
import { repoConfigFor, repoValues } from "@/modules/agents/utils/repoConfig.utils.ts";
import {
  AgentRepository,
  type AgentSpawn,
  AppendService,
  type ManagedOrchestrator,
  type Orchestrator,
} from "@/modules/journal/index.ts";

/** `agent_spawn`: checks the repo is the orchestrator's, writes the brief to its home
 * and puts the agent in `spawning`. The worktree and the session follow in the
 * outbox, so the call returns at once. */
export class SpawnUseCase extends UseCase<
  SpawnInput,
  Result<SpawnOutput, OperationError>
> {
  private readonly lookup = this.makeService(LookupService);
  private readonly agents = this.makeRepository(AgentRepository);
  private readonly appender = this.makeService(AppendService);

  async execute(input: SpawnInput): Promise<Result<SpawnOutput, OperationError>> {
    const found = this.lookup.orchestrator(input.orchestrator);
    if (!found.ok) return found;
    const orchestrator = found.value;
    const managed = orchestrator.managed;
    if (managed === null || orchestrator.archivedAt !== null) {
      return err({
        code: "forbidden",
        message: `orchestrator ${orchestrator.name} was not created by orch new, or is archived; it cannot spawn`,
      });
    }
    if (this.agents.byName(orchestrator.id, input.name) !== null) {
      return err({ code: "conflict", message: `an agent named "${input.name}" exists` });
    }
    const repo = await this.repoIn(input.repo, managed);
    if (!repo.ok) return repo;
    const spawn = await this.planSpawn(input, repo.value, managed);
    if (!spawn.ok) return spawn;
    const agentId = newId(
      "ag",
      this.gateways.clock.nowMs(),
      (id) => this.agents.byId(id) !== null,
    );
    this.appender.append(
      {
        type: "AgentSpawnRequested",
        agentId,
        orchestratorId: orchestrator.id,
        name: input.name,
        spawn: spawn.value,
      },
      `${this.ctx.caller.scope}:spawn`,
    );
    return ok(this.output(agentId, input.name, orchestrator, spawn.value));
  }

  /** The repo, absolute, existing, and inside the workspace or a scope root. */
  private async repoIn(
    raw: string,
    managed: ManagedOrchestrator,
  ): Promise<Result<AbsPath, OperationError>> {
    const repo = resolveUserPath(raw, this.gateways.env.home());
    if (repo === null) {
      return err({ code: "invalid_input", message: `repo must be absolute: ${raw}` });
    }
    const roots = [managed.workspace, ...managed.scope];
    if (!roots.some((root) => isWithin(repo, root))) {
      return err({
        code: "forbidden",
        message: `${repo} is outside this orchestrator's workspace and scope (${roots.join(", ")})`,
      });
    }
    const isRepo = await this.gateways.fs.exists(joinAbs(repo, ".git"));
    if (!isRepo) return err({ code: "not_found", message: `${repo} is not a git repo` });
    return ok(repo);
  }

  private async planSpawn(
    input: SpawnInput,
    repo: AbsPath,
    managed: ManagedOrchestrator,
  ): Promise<Result<AgentSpawn, OperationError>> {
    const home = this.gateways.env.home();
    const settings = repoConfigFor(this.config.repos, repo, home);
    const base = input.base ?? settings.base;
    const services = input.services ?? settings.services;
    const values = repoValues(repo, input.name, input.branch, base, services);
    const filled = fillTemplate(settings.folder, values);
    const worktree = filled.ok ? resolveUserPath(filled.value, home) : null;
    if (worktree === null) {
      const why = filled.ok ? `not absolute: ${filled.value}` : filled.error;
      return err({ code: "invalid_input", message: `the worktree folder is ${why}` });
    }
    const brief = await this.briefText(input);
    if (!brief.ok) return brief;
    const briefs = joinAbs(this.absolute(managed.home), "briefs");
    const briefPath = joinAbs(briefs, `${input.name}.md`);
    await this.gateways.fs.mkdir(briefs);
    await this.gateways.fs.writeFile(briefPath, brief.value);
    return ok({ repo, worktree, branch: input.branch, base, services, briefPath });
  }

  private async briefText(input: SpawnInput): Promise<Result<string, OperationError>> {
    if (input.brief !== undefined) return ok(input.brief);
    const path = resolveUserPath(input.briefFile ?? "", this.gateways.env.home());
    if (path === null || !(await this.gateways.fs.exists(path))) {
      return err({
        code: "not_found",
        message: `no brief file ${input.briefFile ?? ""}`,
      });
    }
    return ok(await this.gateways.fs.readFile(path));
  }

  private absolute(path: string): AbsPath {
    return resolveUserPath(path, this.gateways.env.home()) ?? this.ctx.paths.home;
  }

  private output(
    agentId: string,
    name: string,
    orchestrator: Orchestrator,
    spawn: AgentSpawn,
  ): SpawnOutput {
    return {
      agentId,
      name,
      orchestrator: orchestrator.name,
      state: "spawning",
      worktree: spawn.worktree,
      briefPath: spawn.briefPath,
    };
  }
}
