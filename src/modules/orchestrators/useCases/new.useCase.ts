import { UseCase } from "@/core/base/useCase.base.ts";
import type { OperationError } from "@/core/types/operation.typedefs.ts";
import type { AbsPath } from "@/core/types/paths.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";
import { err, ok } from "@/core/utils/result.utils.ts";
import { newId } from "@/modules/agents/index.ts";
import {
  AppendService,
  type Launch,
  type Orchestrator,
  ProjectionsRepository,
} from "@/modules/journal/index.ts";
import { ADDITIONAL_DIRECTORIES_CLAUDE_MD } from "@/modules/orchestrators/constants/orchestrators.constants.ts";
import type { NewInput, NewOutput } from "@/modules/orchestrators/schemas/new.schema.ts";
import { HomeFolderService } from "@/modules/orchestrators/services/homeFolder.service.ts";
import { OrchestratorStarterService } from "@/modules/orchestrators/services/orchestratorStarter.service.ts";
import { WorkspaceService } from "@/modules/orchestrators/services/workspace.service.ts";
import { withModel } from "@/modules/orchestrators/utils/modelFlag.utils.ts";

/** `orch new`: renders the orchestrator's home, stores how to start it (cwd in the
 * workspace, its home and scope as `--add-dir`, the configured extra flags, with the `--model` of `model` in place of theirs) and starts
 * it in a new Herdr space. The workspace is a configured id, `other` (its own home, no
 * repos) or a folder; the git repos directly under it are the scope, plus any `scope`
 * given. If the start fails the orchestrator still exists, and the
 * supervisor keeps trying. */
export class NewUseCase extends UseCase<NewInput, Result<NewOutput, OperationError>> {
  private readonly projections = this.makeRepository(ProjectionsRepository);
  private readonly appender = this.makeService(AppendService);
  private readonly homes = this.makeService(HomeFolderService);
  private readonly workspaces = this.makeService(WorkspaceService);
  private readonly starter = this.makeShared(OrchestratorStarterService);

  async execute(input: NewInput): Promise<Result<NewOutput, OperationError>> {
    if (this.projections.orchestratorByName(input.name) !== null) {
      return err({
        code: "conflict",
        message: `an orchestrator named "${input.name}" exists`,
      });
    }
    const workspace = await this.workspaces.resolve(
      input.workspace,
      this.homes.homeOf(input.name),
    );
    if (!workspace.ok) return workspace;
    const roots = await Promise.all(
      input.scope.map((raw) => this.workspaces.folder(raw)),
    );
    const scope: AbsPath[] = [...workspace.value.repos];
    for (const root of roots) {
      if (!root.ok) return root;
      if (!scope.includes(root.value)) scope.push(root.value);
    }
    const home = await this.homes.render(input.name, workspace.value.path, scope);
    const sessionId = this.gateways.random.uuid();
    const launch: Launch = {
      command: [this.config.orchestrators.claude],
      flags: [
        ...[home, ...scope].flatMap((dir) =>
          dir === workspace.value.path ? [] : ["--add-dir", dir],
        ),
        ...(input.model === undefined
          ? this.config.orchestrators.extraArgs
          : withModel(this.config.orchestrators.extraArgs, input.model)),
      ],
      cwd: workspace.value.path,
      env: { [ADDITIONAL_DIRECTORIES_CLAUDE_MD]: "1" },
    };
    const orchestratorId = newId(
      "or",
      this.gateways.clock.nowMs(),
      (id) => this.projections.orchestratorById(id) !== null,
    );
    const created = this.appender.append(
      {
        type: "OrchestratorCreated",
        orchestratorId,
        name: input.name,
        home,
        workspace: workspace.value.path,
        scope,
        sessionId,
        launch,
      },
      `${this.ctx.caller.scope}:new`,
    );
    const orchestrator = created.state.orchestrators.get(orchestratorId);
    if (orchestrator === undefined) {
      return err({ code: "internal", message: "the orchestrator was not created" });
    }
    const started = await this.starter.start(orchestrator);
    return ok(this.output(started.ok ? started.value : orchestrator, started));
  }

  private output(
    orchestrator: Orchestrator,
    started: Result<Orchestrator, string>,
  ): NewOutput {
    const managed = orchestrator.managed;
    return {
      orchestratorId: orchestrator.id,
      name: orchestrator.name,
      home: managed?.home ?? "",
      workspace: managed?.workspace ?? "",
      sessionId: managed?.sessionId ?? "",
      terminal: orchestrator.terminalId,
      argv: [...(managed?.argv ?? [])],
      started: started.ok,
      error: started.ok ? null : started.error,
    };
  }
}
